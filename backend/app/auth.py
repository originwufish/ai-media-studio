"""账号与会话：SQLite 用户库 + HttpOnly Cookie 会话 + 注册审批。

设计取舍：
- 只用标准库（sqlite3 / hashlib / smtplib），不引新依赖，离线机器也能直接跑。
- 会话用 HttpOnly Cookie，同时支持 Authorization: Bearer，方便前端托管在别的域时改用 token。
- 第一个注册的账号自动成为管理员且直接可用（否则没人能审批）；之后注册的账号一律 pending，
  管理员在邮箱里点「通过」或站内「账号管理」页审批后才能登录。
- 角色只有两种：admin 能用「设置」+「账号管理」，user 只能用图片/视频/语音。

环境变量：
  AMS_DB_PATH         用户库路径，默认 backend/data/ams.db
  AMS_ALLOW_REGISTER  1/0 是否开放注册（默认 1）
  AMS_SESSION_TTL     会话有效期秒数，默认 7 天
  AMS_COOKIE_SAMESITE Cookie 的 SameSite，默认 lax；前端跨域托管时改 none（需 https）
  AMS_ADMIN_EMAIL     审批通知收件人，默认 2857299831@qq.com
  AMS_SMTP_HOST/PORT  发信服务器，默认 smtp.qq.com:465（SSL）
  AMS_SMTP_USER/PASS  SMTP 账号与「授权码」（QQ 邮箱在设置里生成，不是登录密码）
  AMS_SMTP_FROM       发件人，默认同 SMTP_USER
  AMS_BASE_URL        邮件里审批链接的地址前缀，如 http://172.16.40.17:8080
"""
from __future__ import annotations

import hashlib
import hmac
import logging
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
import os
import re
import secrets
import sqlite3
import time
from typing import Optional

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import HTMLResponse
from pydantic import BaseModel

logger = logging.getLogger("ams.auth")

_BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.environ.get("AMS_DB_PATH") or os.path.join(_BACKEND, "data", "ams.db")
SESSION_COOKIE = "ams_session"
SESSION_TTL = int(os.environ.get("AMS_SESSION_TTL") or 7 * 24 * 3600)
COOKIE_SAMESITE = (os.environ.get("AMS_COOKIE_SAMESITE") or "lax").lower()
ALLOW_REGISTER = (os.environ.get("AMS_ALLOW_REGISTER", "1").strip().lower()
                  not in ("0", "", "false", "no"))
PBKDF2_ROUNDS = 200_000
USERNAME_RE = re.compile(r"^[\w\u4e00-\u9fa5.\-]{3,32}$")

# ── 注册审批：新账号先 pending，管理员在邮箱点「通过」后才可登录 ──
ADMIN_EMAIL = os.environ.get("AMS_ADMIN_EMAIL") or "2857299831@qq.com"
SMTP_HOST = os.environ.get("AMS_SMTP_HOST") or "smtp.qq.com"
SMTP_PORT = int(os.environ.get("AMS_SMTP_PORT") or 465)
SMTP_USER = os.environ.get("AMS_SMTP_USER") or ""
SMTP_PASS = os.environ.get("AMS_SMTP_PASS") or ""      # QQ 邮箱的「授权码」，不是登录密码
SMTP_FROM = os.environ.get("AMS_SMTP_FROM") or SMTP_USER or ADMIN_EMAIL
PUBLIC_BASE = (os.environ.get("AMS_BASE_URL") or "").rstrip("/")   # 邮件里点开的地址前缀
MAIL_READY = bool(SMTP_USER and SMTP_PASS)

router = APIRouter(prefix="/api/auth", tags=["auth"])


# ── 存储层 ────────────────────────────────────────────────
def _conn() -> sqlite3.Connection:
    d = os.path.dirname(DB_PATH)
    if d:
        os.makedirs(d, exist_ok=True)
    c = sqlite3.connect(DB_PATH, timeout=15)
    c.row_factory = sqlite3.Row
    return c


def init_db() -> None:
    with _conn() as c:
        c.execute(
            """CREATE TABLE IF NOT EXISTS users(
                   id       INTEGER PRIMARY KEY AUTOINCREMENT,
                   username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                   pw       TEXT NOT NULL,
                   role     TEXT NOT NULL DEFAULT 'user',
                   status   TEXT NOT NULL DEFAULT 'active',
                   rtoken   TEXT,
                   created  REAL NOT NULL,
                   decided  REAL)"""
        )
        # 老库平滑升级：缺列就补（status 默认 active，不影响已存在的账号）
        cols = {r["name"] for r in c.execute("PRAGMA table_info(users)")}
        for col, ddl in (("status", "TEXT NOT NULL DEFAULT 'active'"),
                         ("rtoken", "TEXT"), ("decided", "REAL")):
            if col not in cols:
                c.execute(f"ALTER TABLE users ADD COLUMN {col} {ddl}")
        c.execute(
            """CREATE TABLE IF NOT EXISTS sessions(
                   token   TEXT PRIMARY KEY,
                   user_id INTEGER NOT NULL,
                   created REAL NOT NULL,
                   expires REAL NOT NULL)"""
        )


def _hash_pw(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), PBKDF2_ROUNDS)
    return f"{salt}${dk.hex()}"


def _verify_pw(password: str, stored: str) -> bool:
    try:
        salt, want = stored.split("$", 1)
    except ValueError:
        return False
    got = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), PBKDF2_ROUNDS).hex()
    return hmac.compare_digest(got, want)


def _row_to_user(row: sqlite3.Row) -> dict:
    keys = row.keys()
    return {"id": row["id"], "username": row["username"], "role": row["role"],
            "status": (row["status"] if "status" in keys else "active") or "active"}


def count_users() -> int:
    with _conn() as c:
        return int(c.execute("SELECT COUNT(*) AS n FROM users").fetchone()["n"])


def create_user(username: str, password: str, role: str = "user", status: str = "active") -> tuple[dict, str]:
    """返回 (用户, 审批 token)。status=pending 时 token 用于邮件里的通过/拒绝链接。"""
    username = (username or "").strip()
    if not USERNAME_RE.match(username):
        raise HTTPException(400, "账号需 3–32 位，可用中英文、数字、下划线、点、短横线")
    if len(password or "") < 6:
        raise HTTPException(400, "密码至少 6 位")
    rtoken = secrets.token_urlsafe(24) if status != "active" else None
    with _conn() as c:
        try:
            cur = c.execute(
                "INSERT INTO users(username, pw, role, status, rtoken, created) VALUES(?,?,?,?,?,?)",
                (username, _hash_pw(password), role, status, rtoken, time.time()),
            )
        except sqlite3.IntegrityError:
            raise HTTPException(409, "这个账号已经被注册了")
        row = c.execute("SELECT * FROM users WHERE id=?", (cur.lastrowid,)).fetchone()
    return _row_to_user(row), rtoken


def authenticate(username: str, password: str) -> dict:
    """校验账号密码；未通过审批的账号抛 403，脚本一眼能看懂原因。"""
    with _conn() as c:
        row = c.execute("SELECT * FROM users WHERE username=?", ((username or "").strip(),)).fetchone()
    if not row or not _verify_pw(password or "", row["pw"]):
        raise HTTPException(401, "账号或密码不对")
    status = (row["status"] or "active")
    if status == "pending":
        raise HTTPException(403, "账号还在等管理员审批，通过后即可登录")
    if status == "rejected":
        raise HTTPException(403, "这次注册没有通过审批")
    return _row_to_user(row)


def new_session(user_id: int) -> str:
    token = secrets.token_urlsafe(32)
    now = time.time()
    with _conn() as c:
        c.execute("DELETE FROM sessions WHERE expires < ?", (now,))
        c.execute("INSERT INTO sessions(token, user_id, created, expires) VALUES(?,?,?,?)",
                  (token, user_id, now, now + SESSION_TTL))
    return token


def drop_session(token: str) -> None:
    if not token:
        return
    with _conn() as c:
        c.execute("DELETE FROM sessions WHERE token=?", (token,))


def user_by_token(token: str) -> Optional[dict]:
    if not token:
        return None
    with _conn() as c:
        row = c.execute(
            """SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
               WHERE s.token=? AND s.expires > ? AND COALESCE(u.status,'active')='active'""",
            (token, time.time()),
        ).fetchone()
    return _row_to_user(row) if row else None


def list_users() -> list[dict]:
    with _conn() as c:
        rows = c.execute("SELECT * FROM users ORDER BY id").fetchall()
    return [dict(_row_to_user(r), created=r["created"]) for r in rows]


def set_role(user_id: int, role: str) -> dict:
    if role not in ("admin", "user"):
        raise HTTPException(400, "角色只能是 admin 或 user")
    with _conn() as c:
        row = c.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
        if not row:
            raise HTTPException(404, "账号不存在")
        if row["role"] == "admin" and role != "admin":
            n = c.execute("SELECT COUNT(*) AS n FROM users WHERE role='admin'").fetchone()["n"]
            if n <= 1:
                raise HTTPException(400, "至少保留一个管理员")
        c.execute("UPDATE users SET role=? WHERE id=?", (role, user_id))
        row = c.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
    return _row_to_user(row)


# ── 审批 ──────────────────────────────────────────────────
def decide(user_id: int, approve: bool) -> dict:
    """管理员决定：通过则 active，拒绝则 rejected；同时作废审批 token。"""
    with _conn() as c:
        row = c.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
        if not row:
            raise HTTPException(404, "账号不存在")
        c.execute("UPDATE users SET status=?, rtoken=NULL, decided=? WHERE id=?",
                  ("active" if approve else "rejected", time.time(), user_id))
        row = c.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
    return _row_to_user(row)


def delete_user(user_id: int, actor_id: Optional[int] = None) -> dict:
    """删账号：连带清掉它的会话。不能删自己，也不能删掉最后一个管理员。"""
    with _conn() as c:
        row = c.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
        if not row:
            raise HTTPException(404, "账号不存在")
        if actor_id is not None and int(row["id"]) == int(actor_id):
            raise HTTPException(400, "不能删除当前登录的账号")
        if row["role"] == "admin":
            n = c.execute("SELECT COUNT(*) AS n FROM users WHERE role='admin'").fetchone()["n"]
            if n <= 1:
                raise HTTPException(400, "至少保留一个管理员")
        c.execute("DELETE FROM sessions WHERE user_id=?", (user_id,))
        c.execute("DELETE FROM users WHERE id=?", (user_id,))
    return {"id": user_id, "username": row["username"], "deleted": True}


def decide_by_token(token: str, approve: bool) -> Optional[dict]:
    """邮箱链接里点开的那条路径：凭 token 找账号，改状态。"""
    if not token:
        return None
    with _conn() as c:
        row = c.execute("SELECT * FROM users WHERE rtoken=?", (token,)).fetchone()
        if not row:
            return None
    return decide(row["id"], approve)


def pending_users() -> list[dict]:
    with _conn() as c:
        rows = c.execute("SELECT * FROM users WHERE COALESCE(status,'active')='pending' ORDER BY id").fetchall()
    return [dict(_row_to_user(r), created=r["created"]) for r in rows]


# ── 邮件 ──────────────────────────────────────────────────
def send_review_mail(username: str, token: str, base_url: str) -> tuple[bool, str]:
    """把审批链接发到管理员邮箱。返回 (是否已发出, 说明/错误)。"""
    if not MAIL_READY:
        return False, "未配置 SMTP（AMS_SMTP_USER / AMS_SMTP_PASS），审批链接只写进服务日志与账号管理页"
    base = (PUBLIC_BASE or base_url or "").rstrip("/")
    ok_url = f"{base}/api/auth/review?token={token}&action=approve"
    no_url = f"{base}/api/auth/review?token={token}&action=reject"
    html = f"""<div style="font-family:-apple-system,'PingFang SC',sans-serif;font-size:14px;color:#15151a;line-height:1.8">
  <p>有人在「本机 AI 工坊」申请注册账号：</p>
  <p style="font-size:16px"><b>{username}</b>（提交时间 {time.strftime('%Y-%m-%d %H:%M')}）</p>
  <p>通过后该账号即可登录，使用图片 / 视频 / 语音；不通过则无法登录。</p>
  <p style="margin:22px 0">
    <a href="{ok_url}" style="display:inline-block;padding:10px 22px;background:#e8573a;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">通过</a>
    <a href="{no_url}" style="display:inline-block;padding:10px 22px;margin-left:10px;background:#e6e6ea;color:#15151a;border-radius:6px;text-decoration:none;font-weight:600">拒绝</a>
  </p>
  <p style="color:#8e8e99;font-size:12px">链接只能用一次，也可以在站内「账号管理」页审批。</p>
</div>"""
    msg = MIMEMultipart("alternative")
    msg["Subject"] = f"[AI 工坊] 注册申请：{username}"
    msg["From"] = SMTP_FROM
    msg["To"] = ADMIN_EMAIL
    msg.attach(MIMEText(html, "html", "utf-8"))
    try:
        if SMTP_PORT == 465:
            with smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=20) as s:
                s.login(SMTP_USER, SMTP_PASS)
                s.sendmail(SMTP_FROM, [ADMIN_EMAIL], msg.as_string())
        else:
            with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=20) as s:
                s.starttls()
                s.login(SMTP_USER, SMTP_PASS)
                s.sendmail(SMTP_FROM, [ADMIN_EMAIL], msg.as_string())
        return True, "审批邮件已发到 " + ADMIN_EMAIL
    except Exception as e:  # 邮件失败不影响注册落库，管理员仍可在站内审批
        return False, f"邮件发送失败：{type(e).__name__}: {e}"


# ── 请求侧工具 ────────────────────────────────────────────
def token_of(request: Request) -> str:
    auth = request.headers.get("authorization") or ""
    if auth.lower().startswith("bearer "):
        return auth[7:].strip()
    return request.cookies.get(SESSION_COOKIE) or ""


def current_user(request: Request) -> Optional[dict]:
    return user_by_token(token_of(request))


def require_user(request: Request) -> dict:
    u = current_user(request)
    if not u:
        raise HTTPException(401, "未登录")
    return u


def require_admin(request: Request) -> dict:
    u = require_user(request)
    if u["role"] != "admin":
        raise HTTPException(403, "仅管理员可访问")
    return u


def _attach_cookie(resp: Response, token: str) -> None:
    resp.set_cookie(
        SESSION_COOKIE, token,
        max_age=SESSION_TTL, httponly=True, samesite=COOKIE_SAMESITE,
        secure=(COOKIE_SAMESITE == "none"), path="/",
    )


# ── 接口 ──────────────────────────────────────────────────
class Cred(BaseModel):
    username: str
    password: str


class RoleIn(BaseModel):
    role: str


@router.post("/register")
def register(body: Cred, request: Request, resp: Response):
    if not ALLOW_REGISTER:
        raise HTTPException(403, "本机已关闭注册（AMS_ALLOW_REGISTER=0）")
    # 首个账号 = 管理员，直接可用（否则没人能审批后续注册）；其余账号一律待审批
    first = count_users() == 0
    role = "admin" if first else "user"
    user, rtoken = create_user(body.username, body.password, role,
                               status="active" if first else "pending")
    if first:
        tok = new_session(user["id"])
        _attach_cookie(resp, tok)
        return {"user": user, "token": tok, "pending": False, "firstAdmin": True,
                "message": "第一个账号已直接成为管理员"}

    base = str(request.base_url).rstrip("/")
    sent, info = send_review_mail(user["username"], rtoken, base)
    # 邮件没配或发失败时，把链接写进服务日志，管理员可手点
    logger.info("注册待审批：%s | 审批链接：%s/api/auth/review?token=%s&action=approve",
                user["username"], PUBLIC_BASE or base, rtoken)
    return {"user": {"username": user["username"]}, "pending": True, "firstAdmin": False,
            "mailSent": sent, "mailInfo": info,
            "message": ("注册申请已提交，审批邮件已发到管理员邮箱" if sent
                        else "注册申请已提交，等待管理员在「账号管理」里审批")}


@router.get("/review", include_in_schema=False)
def review(token: str = "", action: str = "approve"):
    """邮件里点开的审批链接：浏览器直接打开，用完即失效。"""
    approve = action != "reject"
    user = decide_by_token(token, approve)
    if not user:
        return HTMLResponse(_review_page(False, "链接无效或已经用过了"), status_code=400)
    if approve:
        return HTMLResponse(_review_page(True, f"已通过「{user['username']}」的注册申请，现在可以登录了"))
    return HTMLResponse(_review_page(True, f"已拒绝「{user['username']}」的注册申请"))


def _review_page(ok: bool, msg: str) -> str:
    color = "#1a7f37" if ok else "#c0392b"
    return f"""<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8">
<title>注册审批</title>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;
  background:#f5f5f7;font-family:-apple-system,'PingFang SC',sans-serif">
<div style="background:#fff;border-radius:14px;padding:34px 38px;max-width:420px;
  box-shadow:0 18px 50px rgba(0,0,0,.12);text-align:center">
  <div style="font-size:15px;color:#8e8e99;letter-spacing:.08em;margin-bottom:10px">AI 工坊 · 注册审批</div>
  <div style="font-size:19px;font-weight:700;color:{color};line-height:1.6">{msg}</div>
  <a href="/" style="display:inline-block;margin-top:22px;padding:10px 22px;background:#e8573a;
    color:#fff;border-radius:6px;text-decoration:none;font-weight:600">回到工作台</a>
</div></body></html>"""


@router.post("/login")
def login(body: Cred, resp: Response):
    user = authenticate(body.username, body.password)   # 未审批的账号在这里抛 403
    tok = new_session(user["id"])
    _attach_cookie(resp, tok)
    # 同源部署靠 Cookie；前端托管在另一个域（GitHub Pages）时 Cookie 常被拦，改用它走 Bearer
    return {"user": user, "token": tok}


@router.post("/logout")
def logout(request: Request, resp: Response):
    drop_session(token_of(request))
    resp.delete_cookie(SESSION_COOKIE, path="/")
    return {"ok": True}


@router.get("/me")
def me(request: Request):
    u = current_user(request)
    if not u:
        raise HTTPException(401, "未登录")
    return {"user": u}


@router.get("/users")
def users(request: Request):
    require_admin(request)
    return {"users": list_users(), "pending": pending_users(),
            "allowRegister": ALLOW_REGISTER, "mailReady": MAIL_READY,
            "adminEmail": ADMIN_EMAIL}


class ApproveIn(BaseModel):
    approve: bool = True


@router.post("/users/{user_id}/approve")
def approve_user(user_id: int, body: ApproveIn, request: Request):
    require_admin(request)
    return {"user": decide(user_id, body.approve)}


@router.post("/users/{user_id}/role")
def change_role(user_id: int, body: RoleIn, request: Request):
    me_u = require_admin(request)
    if user_id == me_u["id"] and body.role != "admin":
        raise HTTPException(400, "不能把自己降级")
    return {"user": set_role(user_id, body.role)}


@router.delete("/users/{user_id}")
def remove_user(user_id: int, request: Request):
    me_u = require_admin(request)
    return delete_user(user_id, actor_id=me_u["id"])
