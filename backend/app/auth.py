"""账号与会话：SQLite 用户库 + HttpOnly Cookie 会话。

设计取舍：
- 只用标准库（sqlite3 / hashlib.pbkdf2_hmac），不引新依赖，离线机器也能直接跑。
- 会话用 HttpOnly Cookie，同时支持 Authorization: Bearer，方便前端托管在别的域时改用 token。
- 第一个注册的账号自动成为管理员（开箱即用：不用先手工建库），之后注册的都是普通用户。
- 角色只有两种：admin 能用「设置」（服务地址、workflow、节点映射、账号管理），user 只能用图片/视频/语音。

环境变量：
  AMS_DB_PATH        用户库路径，默认 backend/data/ams.db
  AMS_ALLOW_REGISTER 1/0 是否开放注册（默认 1）
  AMS_SESSION_TTL    会话有效期秒数，默认 7 天
  AMS_COOKIE_SAMESITE  Cookie 的 SameSite，默认 lax；前端跨域托管时改 none（需 https）
"""
from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
import sqlite3
import time
from typing import Optional

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel

_BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.environ.get("AMS_DB_PATH") or os.path.join(_BACKEND, "data", "ams.db")
SESSION_COOKIE = "ams_session"
SESSION_TTL = int(os.environ.get("AMS_SESSION_TTL") or 7 * 24 * 3600)
COOKIE_SAMESITE = (os.environ.get("AMS_COOKIE_SAMESITE") or "lax").lower()
ALLOW_REGISTER = (os.environ.get("AMS_ALLOW_REGISTER", "1").strip().lower()
                  not in ("0", "", "false", "no"))
PBKDF2_ROUNDS = 200_000
USERNAME_RE = re.compile(r"^[\w\u4e00-\u9fa5.\-]{3,32}$")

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
                   created  REAL NOT NULL)"""
        )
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
    return {"id": row["id"], "username": row["username"], "role": row["role"]}


def count_users() -> int:
    with _conn() as c:
        return int(c.execute("SELECT COUNT(*) AS n FROM users").fetchone()["n"])


def create_user(username: str, password: str, role: str = "user") -> dict:
    username = (username or "").strip()
    if not USERNAME_RE.match(username):
        raise HTTPException(400, "账号需 3–32 位，可用中英文、数字、下划线、点、短横线")
    if len(password or "") < 6:
        raise HTTPException(400, "密码至少 6 位")
    with _conn() as c:
        try:
            cur = c.execute(
                "INSERT INTO users(username, pw, role, created) VALUES(?,?,?,?)",
                (username, _hash_pw(password), role, time.time()),
            )
        except sqlite3.IntegrityError:
            raise HTTPException(409, "这个账号已经被注册了")
        row = c.execute("SELECT * FROM users WHERE id=?", (cur.lastrowid,)).fetchone()
    return _row_to_user(row)


def authenticate(username: str, password: str) -> Optional[dict]:
    with _conn() as c:
        row = c.execute("SELECT * FROM users WHERE username=?", ((username or "").strip(),)).fetchone()
    if row and _verify_pw(password or "", row["pw"]):
        return _row_to_user(row)
    return None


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
               WHERE s.token=? AND s.expires > ?""",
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
def register(body: Cred, resp: Response):
    if not ALLOW_REGISTER:
        raise HTTPException(403, "本机已关闭注册（AMS_ALLOW_REGISTER=0）")
    # 首个账号 = 管理员，之后都是普通用户
    role = "admin" if count_users() == 0 else "user"
    user = create_user(body.username, body.password, role)
    _attach_cookie(resp, new_session(user["id"]))
    return {"user": user, "firstAdmin": role == "admin"}


@router.post("/login")
def login(body: Cred, resp: Response):
    user = authenticate(body.username, body.password)
    if not user:
        raise HTTPException(401, "账号或密码不对")
    _attach_cookie(resp, new_session(user["id"]))
    return {"user": user}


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
    return {"users": list_users(), "allowRegister": ALLOW_REGISTER}


@router.post("/users/{user_id}/role")
def change_role(user_id: int, body: RoleIn, request: Request):
    me_u = require_admin(request)
    if user_id == me_u["id"] and body.role != "admin":
        raise HTTPException(400, "不能把自己降级")
    return {"user": set_role(user_id, body.role)}
