"""Uvicorn entry for local dev: serves the Vite-built production bundle.

The FastAPI app is `app.main:app` with its `/` route swapped so it serves
frontend/dist/index.html (hashed asset names = no browser-cache surprises)
instead of the in-repo single-file index.html. All other routes, mounts
and the ComfyUI broadcast lifespan are untouched.
"""
import os

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import main as _main
from . import auth as _auth

_dist = os.path.abspath(os.path.join(os.path.dirname(_main.__file__), "..", "..", "frontend", "dist"))
_frontend = os.path.abspath(os.path.join(os.path.dirname(_main.__file__), "..", "..", "frontend"))


def server() -> FastAPI:
    app = FastAPI(title=_main.app.title, description=_main.app.description, version=_main.app.version)

    # ── 跨域：前端被托管在 GitHub Pages 之类的另一个域时，必须放行 API 调用 ──
    # CORS_ORIGINS 逗号分隔，默认 *（公开演示）。生产可收紧成自己的站点域名。
    _origins = [o.strip() for o in os.environ.get("CORS_ORIGINS", "*").split(",") if o.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=_origins,
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["*"],
    )

    # ── 账号：设定页与配置类接口只给管理员，普通用户只能用图片/视频/语音 ──
    _auth.init_db()
    _AUTH_FREE = {
        "/api/auth/login", "/api/auth/register", "/api/auth/logout", "/api/auth/me",
        "/api/auth/review",                  # 邮件里的审批链接，不能要求登录
        "/api/health", "/api/voices",        # 探活与音色列表：登录前就要能用
    }
    _ADMIN_ONLY = ("/api/config", "/api/workflows")

    @app.middleware("http")
    async def _auth_guard(request, call_next):
        path = request.url.path
        # 静态资源与 CORS 预检一律放行
        if request.method == "OPTIONS" or not path.startswith("/api/"):
            return await call_next(request)
        if path in _AUTH_FREE:
            return await call_next(request)
        user = _auth.current_user(request)
        if not user:
            return JSONResponse({"detail": "未登录或会话已过期"}, status_code=401,
                                headers={"Access-Control-Allow-Origin": "*"})
        if path.startswith(_ADMIN_ONLY) and user["role"] != "admin":
            return JSONResponse({"detail": "仅管理员可访问设置"}, status_code=403,
                                headers={"Access-Control-Allow-Origin": "*"})
        return await call_next(request)

    # ── 公开演示模式：前端 pages 版隐藏设置页，后端也要把配置类接口关掉，不然直接 curl 就能拿到内网地址 ──
    _public = os.environ.get("AMS_PUBLIC_MODE", "0").strip().lower() not in ("0", "", "false", "no")

    @app.middleware("http")
    async def _public_guard(request, call_next):
        if _public and request.url.path.startswith(("/api/config", "/api/workflows")):
            return JSONResponse(
                {"detail": "公开演示模式：配置接口已关闭"},
                status_code=403,
                headers={"Access-Control-Allow-Origin": "*"},
            )
        return await call_next(request)

    # copy exception handlers
    for cls, handler in _main.app.exception_handlers.items():
        app.add_exception_handler(cls, handler)

    # copy routes: swap the "/" handler for the dist index
    index_html = os.path.join(_dist, "index.html") if os.path.isdir(_dist) else None
    # dist/index.html 每次 rebuild 都会换掉 assets 的 hash 文件名，如果浏览器缓存了旧 HTML，
    # 就会去请求已被删除的旧 assets → 白屏。所以 HTML 一律禁止缓存，assets 本身带 hash 可长缓存。
    _no_cache = {"Cache-Control": "no-cache, no-store, must-revalidate", "Pragma": "no-cache", "Expires": "0"}
    for route in _main.app.routes:
        path = getattr(route, "path", None)
        if path == "/" and index_html:
            @app.get("/", include_in_schema=False)
            async def _dist_index():
                return FileResponse(index_html, headers=_no_cache)
            continue
        app.router.routes.append(route)

    # 账号接口（放在 SPA 兜底路由之前注册）
    app.include_router(_auth.router)

    # hashed build assets
    if os.path.isdir(os.path.join(_dist, "assets")):
        app.mount("/assets", StaticFiles(directory=os.path.join(_dist, "assets")), name="dist-assets")

    # 运行时部署配置（dist 根，未挂载静态目录，单独给一条路由；不允许缓存，改配置即生效）
    @app.get("/runtime-config.js", include_in_schema=False)
    async def _runtime_config():
        p = os.path.join(_dist, "runtime-config.js")
        if os.path.isfile(p):
            return FileResponse(p, media_type="application/javascript", headers=_no_cache)
        raise HTTPException(404)

    # SPA fallback for deep links (hash is client-side; this catches rare non-API 404s)
    @app.get("/{full_path:path}", include_in_schema=False)
    async def _spa(full_path: str):
        if full_path.startswith(("api", "ws", "output", "voices", "static", "assets", "docs", "openapi.json")):
            raise HTTPException(404)
        if index_html:
            return FileResponse(index_html, headers=_no_cache)
        raise HTTPException(404)

    # 示例媒体兜底：video-prompts.json 引用的视频/参考图实际存放在 提示词/结果文件/
    # （1.mp4 ~ 3.mp4 / 结果N.mp4 / 参考图N.png），而 /static 只挂 frontend/。
    # 若 frontend/ 根目录没有该文件，则尝试从 结果文件/ 目录补一份。
    _extra_media = os.path.join(_frontend, "..", "提示词", "结果文件")
    _extra_media = os.path.abspath(_extra_media)
    if os.path.isdir(_extra_media):
        @app.get("/media-fallback/{filename}", include_in_schema=False)
        async def _media_fallback(filename: str):
            p = os.path.join(_extra_media, os.path.basename(filename))
            if os.path.isfile(p):
                from fastapi.responses import FileResponse as FR
                ext = os.path.splitext(p)[1].lower()
                mt = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
                      ".mp4": "video/mp4", ".webm": "video/webm"}.get(ext, "application/octet-stream")
                return FR(p, media_type=mt)
            raise HTTPException(404)

    # share lifespan with main app (ComfyUI WS broadcast)
    app.router.lifespan_context = _main.app.router.lifespan_context
    return app
