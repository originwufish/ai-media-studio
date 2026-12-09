"""Uvicorn entry for local dev: serves the Vite-built production bundle.

The FastAPI app is `app.main:app` with its `/` route swapped so it serves
frontend/dist/index.html (hashed asset names = no browser-cache surprises)
instead of the in-repo single-file index.html. All other routes, mounts
and the ComfyUI broadcast lifespan are untouched.
"""
import os

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from . import main as _main

_dist = os.path.abspath(os.path.join(os.path.dirname(_main.__file__), "..", "..", "frontend", "dist"))


def server() -> FastAPI:
    app = FastAPI(title=_main.app.title, description=_main.app.description, version=_main.app.version)

    # copy exception handlers
    for cls, handler in _main.app.exception_handlers.items():
        app.add_exception_handler(cls, handler)

    # copy routes: swap the "/" handler for the dist index
    index_html = os.path.join(_dist, "index.html") if os.path.isdir(_dist) else None
    for route in _main.app.routes:
        path = getattr(route, "path", None)
        if path == "/" and index_html:
            @app.get("/", include_in_schema=False)
            async def _dist_index():
                return FileResponse(index_html)
            continue
        app.router.routes.append(route)

    # hashed build assets (not served by the /static mount, which points at the repo)
    if os.path.isdir(os.path.join(_dist, "assets")):
        app.mount("/assets", StaticFiles(directory=os.path.join(_dist, "assets")), name="dist-assets")

    # SPA fallback for deep links like /#video (hash is client-side; this
    # catches rare non-API 404s)
    @app.get("/{full_path:path}", include_in_schema=False)
    async def _spa(full_path: str):
        if full_path.startswith(("api", "ws", "output", "voices", "static", "assets", "docs", "openapi.json")):
            raise HTTPException(404)
        if index_html:
            return FileResponse(index_html)
        raise HTTPException(404)

    # share lifespan with main app (ComfyUI WS broadcast)
    app.router.lifespan_context = _main.app.router.lifespan_context
    return app
