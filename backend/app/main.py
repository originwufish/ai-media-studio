"""AI Media Studio — FastAPI backend.

Docker 一键拉起的本地 AI 音视频生成工作台。

架构：
┌──────────────────────────────────────────────────────────────────┐
│  本容器 (FastAPI + WebUI)                                       │
│                                                                  │
│  POST /api/image/text2img  ──┐                                  │
│  POST /api/image/img2img    ──┤                                  │
│  POST /api/video/text2vid   ──┼──▶ ComfyUI 标准 API            │
│  POST /api/video/img2vid    ──┤    POST /prompt                │
│  POST /api/music/text2music ──┤    GET  /history/{id}          │
│                               │    GET  /view                  │
│                               │    POST /upload/image          │
│  POST /api/tts ────────────────▶ IndexTTS2                     │
│                                                                  │
│  GET/POST /api/config ───────  运行时配置（地址/node_id/workflow）│
│  GET/POST /api/workflows ───── workflow 文件管理                 │
└──────────────────────────────────────────────────────────────────┘
"""
import asyncio
import io
import json
import math
import os
import re
import time
import uuid
import aiofiles

from contextlib import asynccontextmanager

from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse
import httpx
import websockets
from pydantic import BaseModel
from typing import Optional

from . import config
from .comfyui_client import client as comfy
from .tts_client import client as tts

# ═══ ComfyUI progress 广播 ═══
_progress_clients: set = set()

async def _comfyui_ws_listener():
    """常驻后台：连 ComfyUI /ws，把进度相关事件广播给前端 WS 客户端。

    转发事件类型：progress（KSampler 精确步进）、progress_state（节点级）、
    execution_start、executing（完成）、exec_error。前端据此推进进度条。
    """
    url = f"ws://{config.COMFYUI_HOST}:{config.COMFYUI_PORT}/ws?clientId=amsv-broadcast"
    watch = {"progress", "progress_state", "execution_start", "executing", "executed", "exec_error", "execution_error", "done"}
    backoff = 1
    while True:
        try:
            async with websockets.connect(url, ping_interval=20) as ws:
                backoff = 1
                async for raw in ws:
                    try:
                        d = json.loads(raw)
                    except Exception:
                        continue
                    t = d.get("type")
                    if t in watch:
                        payload = json.dumps({"type": t, "data": d.get("data")})
                        dead = []
                        for c in _progress_clients:
                            try:
                                await c.send_text(payload)
                            except Exception:
                                dead.append(c)
                        for c in dead:
                            _progress_clients.discard(c)
        except Exception:
            pass
        await asyncio.sleep(backoff)
        backoff = min(backoff * 2, 30)

@asynccontextmanager
async def lifespan(app: FastAPI):
    task = asyncio.create_task(_comfyui_ws_listener())
    yield
    task.cancel()

app = FastAPI(
    title="AI Media Studio",
    description="本地 AI 音视频生成工作台 — Docker 一键部署，数据不出内网",
    version="0.1.0",
    lifespan=lifespan,
)

frontend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "frontend"))
if os.path.isdir(frontend_dir):
    app.mount("/static", StaticFiles(directory=frontend_dir), name="static")

# 预置音色参考音频（给前端试听用）
os.makedirs(config.VOICES_SPK_DIR, exist_ok=True)
app.mount("/voices", StaticFiles(directory=config.VOICES_DIR), name="voices")

os.makedirs(config.OUTPUT_DIR, exist_ok=True)
INPUT_DIR = os.path.join(config.OUTPUT_DIR, "input")
os.makedirs(INPUT_DIR, exist_ok=True)

# ═══════════════════════════════════════════════════════════════════
# 运行时配置（可被 WebUI 修改，持久化到 config.json）
# ═══════════════════════════════════════════════════════════════════

CONFIG_FILE = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "config.json"))

DEFAULT_CONFIG = {
    "comfyui_host": config.COMFYUI_HOST,
    "comfyui_port": int(config.COMFYUI_PORT),
    "tts_host": config.TTS_HOST,
    "tts_port": int(config.TTS_PORT),
    # IndexTTS2 的合成结果先传 MinIO，返回的是对象 key（/k3s/indextts/xxx.wav），
    # 需要这个地址才能拼出可下载的 URL（自签证书）
    "tts_result_base": config.TTS_RESULT_BASE,
    "workflows": {
        "text2img_zimage": {
            "file": "image_z_image_turbo_api.json",
            "label": "Z-Image-Turbo 文生图（快速）",
            "nodes": {
                "prompt": "57:27.text",
                "width": "57:13.width",
                "height": "57:13.height",
                "seed": "57:3.seed",
            },
        },
        "text2img_qwen": {
            "file": "qwen_image_2.1_t2i_api.json",
            "label": "Qwen Image 2.1 文生图（简单/专家）",
            "nodes": {
                "prompt": "471.prompt",
                "negative": "452.negative_prompt",
                "width": "456.width",
                "height": "456.height",
                "batch": "456.batch_size",
                "seed": "458.seed",
                "refine": "474.switch",
            },
        },
        "img2img_qwen": {
            "file": "qwen_image_2.1_i2i_api.json",
            "label": "Qwen Image 2.1 编辑图片（简单/专家）",
            "nodes": {
                "prompt": "500.prompt",
                "image": "470.image",
                "width": "456.width",
                "height": "456.height",
                "seed": "458.seed",
                "refine": "484.switch",
            },
        },
        "video_minimax": {
            "file": "Minimax_all_enhance.json",
            "label": "MiniMax H3 视频（文生/单图/首尾帧/全能参考）",
            "nodes": {
                "prompt": "83.text",
                "duration": "84.value",
                "image_0": "97.image",
                "image_1": "101.image",
                "image_2": "132.image",
                "aspect_ratio": "105.aspect_ratio",
                "megapixels": "105.megapixels",
            },
        },
        "music_ace": {
            "file": "audio_ace_step_1_5_checkpoint.json",
            "label": "ACE-Step 1.5 音乐",
            "nodes": {
                "prompt": "94.tags",
                "seed": "3.seed",
                "duration": "98.seconds",
            },
        },
    },
}


def load_config() -> dict:
    """加载运行时配置（优先 config.json，否则用默认值）。"""
    if os.path.isfile(CONFIG_FILE):
        with open(CONFIG_FILE, "r", encoding="utf-8") as f:
            saved = json.load(f)
        # 合并：saved 覆盖 DEFAULT
        merged = json.loads(json.dumps(DEFAULT_CONFIG))
        _deep_update(merged, saved)
        return merged
    return json.loads(json.dumps(DEFAULT_CONFIG))


def save_config(cfg: dict):
    with open(CONFIG_FILE, "w", encoding="utf-8") as f:
        json.dump(cfg, f, ensure_ascii=False, indent=2)


def _deep_update(base: dict, override: dict):
    for k, v in override.items():
        if isinstance(v, dict) and isinstance(base.get(k), dict):
            _deep_update(base[k], v)
        else:
            base[k] = v


def get_runtime() -> tuple:
    """返回 (comfyui_base_url, ws_url, tts_base_url) 基于当前配置。"""
    cfg = load_config()
    comfy_base = f"http://{cfg['comfyui_host']}:{cfg['comfyui_port']}"
    ws_url = f"ws://{cfg['comfyui_host']}:{cfg['comfyui_port']}/ws"
    tts_base = f"http://{cfg['tts_host']}:{cfg['tts_port']}"
    return comfy_base, ws_url, tts_base


def get_workflow_config(key: str) -> dict:
    """获取指定 workflow 的运行时配置。"""
    cfg = load_config()
    return cfg["workflows"].get(key, {})


# ═══════════════════════════════════════════════════════════════════
# 辅助
# ═══════════════════════════════════════════════════════════════════

async def save_to_output(data: bytes, prefix: str, ext: str) -> str:
    fname = f"{prefix}_{uuid.uuid4().hex[:8]}{ext}"
    path = os.path.join(config.OUTPUT_DIR, fname)
    async with aiofiles.open(path, "wb") as f:
        await f.write(data)
    return fname


def build_overrides(node_map: dict, params: dict) -> dict:
    """根据 node_map 和前端参数构建 overrides dict。

    node_map: {"prompt": "57:27.text", "width": "57:13.width", ...}
    params:   {"prompt": "...", "width": 1024, ...}
    值为 None 或空字符串的参数跳过；False 和 0 会写入（用于 switch 开关）。
    """
    overrides = {}
    for param_name, value in params.items():
        if value is None or value == "":
            continue
        node_key = node_map.get(param_name)
        if node_key:
            overrides[node_key] = value
    return overrides


# ── 宽高比 → (宽, 高)，按分辨率档位 ─────────────────────────────────

ASPECT_RATIOS = {
    "auto": (1024, 1024),
    "1:1": (1024, 1024),
    "2:3": (832, 1248),
    "3:2": (1248, 832),
    "3:4": (896, 1152),
    "4:3": (1152, 896),
    "9:16": (768, 1344),
    "16:9": (1344, 768),
    "21:9": (1680, 720),
}

RESOLUTIONS = {
    "1K": 1.0,
    "1.5K": 1.25,
    "2K": 1.41,
    "4K": 2.0,
}


def resolve_size(aspect: str, res: str, width: int = 0, height: int = 0):
    """根据宽高比 + 分辨率档位计算 (w, h)。width/height 显式传入时优先。"""
    if width > 0 and height > 0:
        return width, height
    base = ASPECT_RATIOS.get(aspect, (1024, 1024))
    scale = RESOLUTIONS.get(res, 1.0)
    w = int(base[0] * scale) // 8 * 8
    h = int(base[1] * scale) // 8 * 8
    return w, h


def image_size(data: bytes) -> tuple[int, int] | None:
    """读图片像素尺寸（Pillow 可用时用它，失败则退回文件头解析）。"""
    try:
        from PIL import Image
        with Image.open(io.BytesIO(data)) as im:
            return im.size
    except Exception:
        pass
    # 兜底：PNG / JPEG 文件头
    try:
        if data[:8] == b"\x89PNG\r\n\x1a\n":
            return int.from_bytes(data[16:20], "big"), int.from_bytes(data[20:24], "big")
        if data[:2] == b"\xff\xd8":
            i = 2
            while i < len(data) - 9:
                if data[i] != 0xFF:
                    i += 1
                    continue
                m = data[i + 1]
                if m in (0xC0, 0xC1, 0xC2):
                    h = int.from_bytes(data[i + 5:i + 7], "big")
                    w = int.from_bytes(data[i + 7:i + 9], "big")
                    return w, h
                if m in (0xD8, 0xD9) or 0xD0 <= m <= 0xD7:
                    i += 2
                    continue
                i += 2 + int.from_bytes(data[i + 2:i + 4], "big")
    except Exception:
        pass
    return None


def fit_to_pixels(w: int, h: int, budget: float) -> tuple[int, int]:
    """按原图宽高比等比缩放到约 budget 个像素，长宽对齐 8 的倍数。"""
    if w <= 0 or h <= 0:
        return 1024, 1024
    scale = math.sqrt(max(budget, 1) / float(w * h))
    nw = max(64, int(w * scale) // 8 * 8)
    nh = max(64, int(h * scale) // 8 * 8)
    return nw, nh


# 视频 ResolutionSelector 只认这几个固定选项
VIDEO_RATIO_LABELS = {
    "1:1 (Square)": 1.0,
    "2:3 (Portrait Photo)": 2 / 3,
    "3:2 (Photo)": 1.5,
    "3:4 (Portrait Standard)": 0.75,
    "4:3 (Standard)": 4 / 3,
    "9:16 (Portrait Widescreen)": 9 / 16,
    "16:9 (Widescreen)": 16 / 9,
    "21:9 (Ultrawide)": 21 / 9,
}


def pick_video_ratio(w: int, h: int) -> tuple[str, float]:
    """按参考图宽高比挑最接近的预设画幅，并给出建议 megapixels（1~1.5）。"""
    if w <= 0 or h <= 0:
        return "16:9 (Widescreen)", 1.5
    r = w / h
    label = min(VIDEO_RATIO_LABELS.items(), key=lambda kv: abs(math.log(kv[1] / r)))[0]
    mp = round(min(1.5, max(1.0, w * h / 1_000_000.0)), 1)
    return label, mp


# ═══════════════════════════════════════════════════════════════════
# 配置 API
# ═══════════════════════════════════════════════════════════════════

@app.get("/api/config")
async def get_config():
    return load_config()


@app.post("/api/config")
async def update_config(request: Request):
    body = await request.json()
    cfg = load_config()
    if "comfyui_host" in body:
        cfg["comfyui_host"] = body["comfyui_host"]
    if "comfyui_port" in body:
        cfg["comfyui_port"] = int(body["comfyui_port"])
    if "tts_host" in body:
        cfg["tts_host"] = body["tts_host"]
    if "tts_port" in body:
        cfg["tts_port"] = int(body["tts_port"])
    if "tts_result_base" in body:
        cfg["tts_result_base"] = body["tts_result_base"]
    save_config(cfg)
    # 运行时切换地址（无需重启容器）
    comfy.set_base_url(f"http://{cfg['comfyui_host']}:{cfg['comfyui_port']}")
    tts.set_base_url(f"http://{cfg['tts_host']}:{cfg['tts_port']}")
    tts.media_base = cfg.get("tts_result_base") or config.TTS_RESULT_BASE
    return cfg


@app.post("/api/config/workflows/{key}")
async def update_workflow_config(key: str, request: Request):
    body = await request.json()
    cfg = load_config()
    if key not in cfg["workflows"]:
        raise HTTPException(404, f"Unknown workflow: {key}")
    wf = cfg["workflows"][key]
    if "file" in body:
        wf["file"] = body["file"]
    if "label" in body:
        wf["label"] = body["label"]
    if "nodes" in body:
        wf["nodes"] = body["nodes"]
    save_config(cfg)
    return wf


# ═══════════════════════════════════════════════════════════════════
# Workflow 文件管理
# ═══════════════════════════════════════════════════════════════════

@app.get("/api/workflows")
async def list_workflows():
    """列出 backend/workflows/ 下所有 JSON 文件。"""
    files = []
    for f in sorted(os.listdir(config.WORKFLOW_DIR)):
        if f.endswith(".json"):
            path = os.path.join(config.WORKFLOW_DIR, f)
            files.append({
                "name": f,
                "size": os.path.getsize(path),
                "modified": os.path.getmtime(path),
            })
    return files


@app.post("/api/workflows/upload")
async def upload_workflow(file: UploadFile = File(...)):
    """上传新的 workflow JSON 文件。"""
    if not file.filename.endswith(".json"):
        raise HTTPException(400, "Only .json files allowed")
    data = await file.read()
    # 验证 JSON
    try:
        json.loads(data)
    except json.JSONDecodeError as e:
        raise HTTPException(400, f"Invalid JSON: {e}")
    path = os.path.join(config.WORKFLOW_DIR, file.filename)
    with open(path, "wb") as f:
        f.write(data)
    return {"name": file.filename, "size": len(data)}


@app.get("/api/workflows/{name}")
async def get_workflow(name: str):
    """获取 workflow JSON 内容（用于查看/编辑 node_id）。"""
    path = os.path.join(config.WORKFLOW_DIR, name)
    if not os.path.isfile(path):
        raise HTTPException(404, "Not found")
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


# ═══════════════════════════════════════════════════════════════════
# 健康检查
# ═══════════════════════════════════════════════════════════════════

@app.get("/api/health")
async def health():
    import httpx
    comfy_base, _, tts_base = get_runtime()
    results = {"comfyui": "unknown", "tts": "unknown"}
    try:
        async with httpx.AsyncClient(timeout=5) as c:
            r = await c.get(f"{comfy_base}/system_stats")
            results["comfyui"] = "ok" if r.status_code == 200 else f"error {r.status_code}"
    except Exception:
        results["comfyui"] = "unreachable"
    try:
        async with httpx.AsyncClient(timeout=5) as c:
            r = await c.get(f"{tts_base}/health")
            results["tts"] = "ok" if r.status_code == 200 else f"error {r.status_code}"
    except Exception:
        results["tts"] = "unreachable"
    return results


@app.websocket("/ws/progress")
async def progress_ws(ws: WebSocket):
    """前端连这里，后端把 ComfyUI progress 事件转发过来。"""
    await ws.accept()
    _progress_clients.add(ws)
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        _progress_clients.discard(ws)


def _broadcast_progress(msg: dict):
    """把单个 ComfyUI WS 事件广播给所有前端客户端（同步调用，用于 on_event 回调）。"""
    t = msg.get("type")
    if t not in ("submitted", "progress", "progress_state", "executed",
                 "execution_start", "executing", "execution_success"):
        return
    payload = json.dumps({"type": t, "data": msg.get("data")})
    dead = []
    for c in list(_progress_clients):
        try:
            asyncio.create_task(c.send_text(payload))
        except Exception:
            dead.append(c)
    for c in dead:
        _progress_clients.discard(c)


def _broadcast_result(kind: str, url: str, filename: str, **extra):
    """生成完成、文件已落盘后主动推给前端。

    视频这种要跑十几分钟的请求，只靠 HTTP 响应返回结果太脆弱：
    浏览器那边连接一断，页面就永远停在「生成中 100%」。所以结果单独走 WS 推送一份，
    前端收到就能渲染，HTTP 响应只是并行的备份通道。
    """
    if not url:
        return
    payload = json.dumps(
        {"type": "result",
         "data": {"kind": kind, "url": url, "filename": filename, **extra}},
        ensure_ascii=False,
    )
    dead = []
    for c in list(_progress_clients):
        try:
            asyncio.create_task(c.send_text(payload))
        except Exception:
            dead.append(c)
    for c in dead:
        _progress_clients.discard(c)


# ═══════════════════════════════════════════════════════════════════
# 图片生成
# ═══════════════════════════════════════════════════════════════════

@app.post("/api/image/text2img")
async def text2image(
    prompt: str = Form(...),
    model: str = Form("qwen2.1"),
    aspect_ratio: str = Form("1:1"),
    resolution: str = Form("1K"),
    batch: int = Form(1),
    seed: int = Form(-1),
    negative_prompt: str = Form(""),
    refine: bool = Form(True),
):
    """文生图。model: z-image（快速）/ qwen2.1（默认走 LLM 扩写 + thinking）。

    refine 对 Qwen 档默认开启（workflow 内置 LLM 提示词扩写）。
    """
    wf_key = "text2img_zimage" if model == "z-image" else "text2img_qwen"
    wf_cfg = get_workflow_config(wf_key)
    if not wf_cfg:
        raise HTTPException(404, f"Workflow config not found: {wf_key}")

    w, h = resolve_size(aspect_ratio, resolution)
    params = {
        "prompt": prompt,
        "width": w,
        "height": h,
        "batch": batch,
    }
    if seed >= 0:
        params["seed"] = seed
    if negative_prompt:
        params["negative"] = negative_prompt
    if model != "z-image" and refine:
        params["refine"] = True

    overrides = build_overrides(wf_cfg["nodes"], params)
    try:
        result = await asyncio.wait_for(
            comfy.generate(wf_cfg["file"], overrides=overrides, timeout=600, on_event=_broadcast_progress),
            timeout=610,
        )
        fname = await save_to_output(result.pop("data"), "img", ".png")
        _broadcast_result("image", f"/output/{fname}", fname, prompt=prompt, mode="文生图",
                          model=model, aspect_ratio=aspect_ratio, resolution=resolution)
        return {"filename": fname, "url": f"/output/{fname}"}
    except Exception as e:
        raise HTTPException(500, f"图片生成失败: {e}")


@app.post("/api/image/img2img")
async def img2img(
    file: UploadFile = File(...),
    prompt: str = Form(""),
    aspect_ratio: str = Form("auto"),
    resolution: str = Form("1K"),
    width: int = Form(0),
    height: int = Form(0),
    refine: bool = Form(True),
    file_1: Optional[UploadFile] = File(None),
    file_2: Optional[UploadFile] = File(None),
):
    """编辑图片 — Qwen 2.1。主图必传，参考图 1/2 可选（多参考编辑）。"""
    wf_cfg = get_workflow_config("img2img_qwen")
    if not wf_cfg:
        raise HTTPException(404, "Workflow config not found: img2img_qwen")

    # 上传主图
    img_data = await file.read()
    input_fname = f"input_{uuid.uuid4().hex[:8]}.png"
    async with aiofiles.open(os.path.join(INPUT_DIR, input_fname), "wb") as f:
        await f.write(img_data)
    uploaded_name = await comfy.upload_image(input_fname, img_data)

    w, h = resolve_size(aspect_ratio, resolution, width, height)
    # 「跟随原图」：auto 时按上传主图的宽高比出图，像素预算对齐分辨率档（1K≈1MP / 1.5K≈1.6MP / 2K≈2MP）
    if aspect_ratio == "auto" and width <= 0:
        sz = image_size(img_data)
        if sz:
            budget = (1024 * RESOLUTIONS.get(resolution, 1.0)) ** 2
            w, h = fit_to_pixels(sz[0], sz[1], budget)
    params = {
        "prompt": prompt or "enhance",
        "image": uploaded_name,
        "width": w,
        "height": h,
    }
    if refine:
        params["refine"] = True

    # 上传可选参考图（workflow 有对应节点时才生效）
    for i, f in enumerate([file_1, file_2], start=1):
        if f is not None and f.filename:
            data = await f.read()
            if not data:
                continue
            iname = f"ref_{uuid.uuid4().hex[:8]}.png"
            async with aiofiles.open(os.path.join(INPUT_DIR, iname), "wb") as af:
                await af.write(data)
            name = await comfy.upload_image(iname, data)
            key = f"image_{i}"
            if key in wf_cfg["nodes"]:
                params[key] = name

    overrides = build_overrides(wf_cfg["nodes"], params)
    try:
        result = await asyncio.wait_for(
            comfy.generate(wf_cfg["file"], overrides=overrides, timeout=600, on_event=_broadcast_progress),
            timeout=610,
        )
        fname = await save_to_output(result.pop("data"), "edit", ".png")
        _broadcast_result("image", f"/output/{fname}", fname, prompt=prompt, mode="编辑图片",
                          aspect_ratio=aspect_ratio, resolution=resolution)
        return {"filename": fname, "url": f"/output/{fname}"}
    except Exception as e:
        raise HTTPException(500, f"图片编辑失败: {e}")


# ═══════════════════════════════════════════════════════════════════
# 视频生成
# ═══════════════════════════════════════════════════════════════════

@app.post("/api/video/generate")
async def video_generate(
    mode: str = Form("text2vid"),
    prompt: str = Form(...),
    duration: int = Form(8),
    aspect_ratio: str = Form("auto"),
    resolution: str = Form("1K"),
    file_0: Optional[UploadFile] = File(None),
    file_1: Optional[UploadFile] = File(None),
    file_2: Optional[UploadFile] = File(None),
):
    """MiniMax H3 视频，四种模式：

    - text2vid  文生视频（无图）
    - img2vid   单图生视频（首帧）
    - firstlast 首尾帧生视频（file_0=首帧 file_1=尾帧）
    - reference 全能参考（file_0/1/2 最多 3 张参考图）

    分辨率最高 1.5K。宽高比 auto 时沿用 workflow 默认。
    """
    if mode not in ("text2vid", "img2vid", "firstlast", "reference"):
        raise HTTPException(400, f"Unknown video mode: {mode}")
    wf_cfg = get_workflow_config("video_minimax")
    if not wf_cfg:
        raise HTTPException(404, "Workflow config not found: video_minimax")

    params = {"prompt": prompt, "duration": duration}

    # 宽高比 → ResolutionSelector（节点要求完整选项值，如 "16:9 (Widescreen)"）
    if aspect_ratio != "auto":
        ratio_labels = {
            "1:1": "1:1 (Square)",
            "2:3": "2:3 (Portrait Photo)",
            "3:2": "3:2 (Photo)",
            "3:4": "3:4 (Portrait Standard)",
            "4:3": "4:3 (Standard)",
            "9:16": "9:16 (Portrait Widescreen)",
            "16:9": "16:9 (Widescreen)",
            "21:9": "21:9 (Ultrawide)",
        }
        label = ratio_labels.get(aspect_ratio)
        if not label:
            raise HTTPException(400, f"视频不支持的宽高比: {aspect_ratio}")
        params["aspect_ratio"] = label
        # 分辨率档位 → megapixels（1K≈1MP, 1.5K≈1.5MP）
        mp = {"1K": 1, "1.5K": 1.5}.get(resolution, 1)
        params["megapixels"] = mp

    # 按模式上传参考图
    first_img = b""
    for i, slot in enumerate(["image_0", "image_1", "image_2"]):
        f = [file_0, file_1, file_2][i]
        if f is not None and f.filename:
            img_data = await f.read()
            if not img_data:
                continue
            if not first_img:
                first_img = img_data
            input_fname = f"input_{uuid.uuid4().hex[:8]}.png"
            async with aiofiles.open(os.path.join(INPUT_DIR, input_fname), "wb") as af:
                await af.write(img_data)
            uploaded_name = await comfy.upload_image(input_fname, img_data)
            params[slot] = uploaded_name

    # 「跟随参考」：auto 且有参考图时，按第一张图的宽高比挑最接近的预设画幅
    if aspect_ratio == "auto" and first_img:
        sz = image_size(first_img)
        if sz:
            label, mp = pick_video_ratio(sz[0], sz[1])
            params["aspect_ratio"] = label
            params["megapixels"] = mp
    # 纯文生视频且 auto：不动，沿用 workflow 里 ResolutionSelector 的默认值（16:9 / 1.5MP）

    overrides = build_overrides(wf_cfg["nodes"], params)
    # 该 workflow 的宽高计算节点 433/434 形如
    #   round(max(b, a * int(b <= 0)) / 32) * 32
    # 其中 b 来自硬编码的 431/432（1580 / 890），只有 b<=0 时才会用 a（ResolutionSelector 105 的输出）。
    # 所以想让 105 的比例真正生效，必须把 431/432 置 0，否则画幅永远是 1568×896。
    if params.get("aspect_ratio"):
        overrides["431.value"] = 0
        overrides["432.value"] = 0
    prefix = _get_wf_input(wf_cfg["file"], "387", "filename_prefix", "H3_Ref2VA")
    # WS executed 事件实时捕获的视频信息（参考 api_think_1.py：不依赖 history）
    executed_video = {}

    def _on_executed(output):
        # VHS_VideoCombine 的 executed output 形如 {"gifs": [{"filename": "H3_Ref2VA_XXXX.mp4", ...}]}
        for key in ("videos", "gifs", "animated", "motion"):
            items = output.get(key) or []
            if items and str(items[0].get("filename", "")).startswith(prefix):
                executed_video.update(items[0])
                return items[0]  # 必须 return，wait_for_completion 靠它记 exec_done
        return None

    gen_err_msg = ""
    out = b""
    try:
        try:
            result = await asyncio.wait_for(
                comfy.generate(
                    wf_cfg["file"], overrides=overrides, timeout=1800,
                    on_event=_broadcast_progress, on_executed=_on_executed,
                ),
                timeout=1810,
            )
            out = result.pop("data")
        except Exception as gen_err:
            # 生成链路报错但 ComfyUI 侧任务可能实际已完成（mp4 写盘滞后、
            # history 偶发缺输出）：不直接 500，交给下面的轮询兜底取文件
            gen_err_msg = str(gen_err)

        # 参考 api_think_1.py：视频结果不信任单点时刻，轮询到真 mp4 可读为止
        if not _is_video_bytes(out):
            # 1) WS executed 实时捕获到的 mp4，重试到可读
            if executed_video.get("filename"):
                for _ in range(6):
                    try:
                        cand = await comfy.fetch_file(
                            executed_video["filename"],
                            executed_video.get("subfolder", ""),
                            executed_video.get("type", "output"),
                        )
                        if _is_video_bytes(cand):
                            out = cand
                            break
                    except Exception:
                        pass
                    await asyncio.sleep(3)
            # 2) 轮询最近 history 等带前缀的 mp4 出现且可读
            if not _is_video_bytes(out):
                out = await _poll_video_from_history(prefix, timeout_sec=120) or b""
            if not _is_video_bytes(out):
                raise HTTPException(
                    500,
                    f"视频生成失败：拿不到视频文件（{gen_err_msg or 'ComfyUI 未产出 mp4'}）",
                )
        fname = await save_to_output(out, f"vid_{mode}", ".mp4")
        url = f"/output/{fname}"
        _broadcast_result("video", url, fname, mode=mode, duration=duration, prompt=prompt,
                          aspect_ratio=aspect_ratio, resolution=resolution)
        return {"filename": fname, "url": url}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"视频生成失败: {e}")


def _get_wf_input(wf_file: str, node_id: str, input_name: str, default):
    """读 workflow 里某节点的默认 input 值（用于取 filename_prefix 等）。"""
    try:
        wf = comfy.load_workflow(wf_file)
        return wf.get(node_id, {}).get("inputs", {}).get(input_name, default)
    except Exception:
        return default


def _is_video_bytes(data) -> bool:
    """按文件头判断是否真是视频（mp4/webm/mov/avi），而不是预览 PNG。"""
    if not isinstance(data, (bytes, bytearray)):
        return False
    head = bytes(data[:16])
    if len(head) < 8:
        return False
    return (
        head[4:8] == b"ftyp"            # mp4 / mov
        or head[:4] == b"\x1a\x45\xdf\xa3"  # webm / mkv
        or head[:4] == b"RIFF"          # avi
    )


async def _poll_video_from_history(prefix: str, timeout_sec: int = 120, interval: float = 5.0) -> bytes | None:
    """轮询最近 history，等带指定前缀的 mp4 出现且 /view 可读（参考 api_think_1.py
    的 _get_video_output 轮询思路，适配远端 ComfyUI：用 /view 代替本地磁盘校验）。"""
    t0 = time.time()
    while time.time() - t0 < timeout_sec:
        try:
            hist = await comfy.get_history_recent(10)
            for pdata in hist.values():
                for node_out in (pdata.get("outputs") or {}).values():
                    for key in ("videos", "gifs", "animated", "motion"):
                        for item in node_out.get(key) or []:
                            name = str(item.get("filename", ""))
                            if item.get("type") == "temp" or name.startswith("ComfyUI_temp_"):
                                continue
                            if not name.lower().endswith((".mp4", ".webm", ".mov", ".mkv")):
                                continue
                            if not name.startswith(prefix):
                                continue
                            try:
                                data = await comfy.fetch_file(
                                    name,
                                    item.get("subfolder", ""),
                                    item.get("type", "output"),
                                )
                                if data and _is_video_bytes(data):
                                    return data
                            except Exception:
                                pass
        except Exception:
            pass
        await asyncio.sleep(interval)
    return None


async def _find_recent_video(prefix: str, max_items: int = 10) -> bytes | None:
    """在最近 history 里找文件名以 prefix 开头的视频，直接下载返回 bytes。"""
    try:
        hist = await comfy.get_history_recent(max_items)
    except Exception:
        return None
    for pdata in hist.values():
        outputs = pdata.get("outputs", {})
        for node_out in outputs.values():
            for key in ("videos", "gifs", "animated", "motion"):
                for item in node_out.get(key) or []:
                    name = str(item.get("filename", ""))
                    # 只要 output 里的真视频，跳过 temp 预览
                    if item.get("type") == "temp" or name.startswith("ComfyUI_temp_"):
                        continue
                    if not name.lower().endswith((".mp4", ".webm", ".mov", ".mkv")):
                        continue
                    if not name.startswith(prefix):
                        continue
                    try:
                        return await comfy.fetch_file(
                            name,
                            item.get("subfolder", ""),
                            item.get("type", "output"),
                        )
                    except Exception:
                        return None
    return None


# ═══════════════════════════════════════════════════════════════════
# 音乐生成
# ═══════════════════════════════════════════════════════════════════

@app.post("/api/music/text2music")
async def text2music(
    prompt: str = Form(...),
    seed: int = Form(-1),
    duration: int = Form(30),
):
    """文生音乐 — ACE-Step 1.5。prompt 对应 tags（风格/情绪/配器描述）。"""
    wf_cfg = get_workflow_config("music_ace")
    if not wf_cfg:
        raise HTTPException(404, "Workflow config not found: music_ace")

    params = {"prompt": prompt, "duration": duration}
    if seed >= 0:
        params["seed"] = seed

    overrides = build_overrides(wf_cfg["nodes"], params)
    try:
        result = await asyncio.wait_for(
            comfy.generate(wf_cfg["file"], overrides=overrides, timeout=600, on_event=_broadcast_progress),
            timeout=610,
        )
        fname = await save_to_output(result.pop("data"), "music", ".mp3")
        return {"filename": fname, "url": f"/output/{fname}"}
    except Exception as e:
        raise HTTPException(500, f"音乐生成失败: {e}")


# ═══════════════════════════════════════════════════════════════════
# 预置音色库
# ═══════════════════════════════════════════════════════════════════

_AUDIO_EXTS = (".wav", ".mp3", ".m4a", ".flac", ".ogg")


def _voice_catalog():
    """扫描 backend/voices/spk/，结合 voices.json 里的显示名与分组，返回音色清单。

    返回 [{key, name, desc, group, file, url, ext}]。分组顺序见 voices.json 的「分组顺序」。
    """
    names, descs, group_of, group_order = {}, {}, {}, []
    vj = os.path.join(config.VOICES_DIR, "voices.json")
    if os.path.isfile(vj):
        try:
            with open(vj, encoding="utf-8") as f:
                data = json.load(f)
            names = {k: v for k, v in (data.get("音色") or {}).items() if isinstance(v, str)}
            descs = {k: v for k, v in (data.get("主播描述") or {}).items() if isinstance(v, str)}
            group_order = [g for g in (data.get("分组顺序") or []) if isinstance(g, str)]
            groups = data.get("分组") or {}
            # 分组里登记过的音色 → 所属分组；顺序也按登记顺序保留
            for gname, keys in groups.items():
                if not isinstance(keys, list):
                    continue
                if gname not in group_order:
                    group_order.append(gname)
                for k in keys:
                    if isinstance(k, str):
                        group_of[k] = gname
        except Exception as e:
            print(f"[voices] 读取 voices.json 失败: {e}", flush=True)

    out = []
    spk = config.VOICES_SPK_DIR
    if os.path.isdir(spk):
        for fn in sorted(os.listdir(spk)):
            base, ext = os.path.splitext(fn)
            if ext.lower() not in _AUDIO_EXTS:
                continue
            out.append({
                "key": base,
                "name": names.get(base) or base,
                "desc": descs.get(base) or "",
                "group": group_of.get(base) or "",
                "file": f"spk/{fn}",
                "url": f"/voices/spk/{fn}",
                "ext": ext.lower().lstrip("."),
            })

    # 排序：先按分组顺序，再按 voices.json 登记顺序，未登记的按 key 追加
    grank = {g: i for i, g in enumerate(group_order)}
    order = {k: i for i, k in enumerate(names.keys())}
    out.sort(key=lambda x: (
        grank.get(x["group"], len(grank)),
        (0, order[x["key"]]) if x["key"] in order else (1, x["key"]),
    ))
    return out


@app.get("/api/voices/groups")
async def list_voice_groups():
    """音色分组名（前端渲染分区标题用）。"""
    vs = _voice_catalog()
    seen, groups = set(), []
    for v in vs:
        g = v["group"]
        if g and g not in seen:
            seen.add(g)
            groups.append(g)
    return {"groups": groups, "count": len(vs)}


def _resolve_voice(key: str):
    """voice_key → (文件绝对路径, 文件名)。找不到返回 None。"""
    if not key:
        return None
    key = os.path.basename(key.strip())
    spk = config.VOICES_SPK_DIR
    for ext in _AUDIO_EXTS:
        p = os.path.join(spk, key + ext)
        if os.path.isfile(p):
            return p, key + ext
    # 也允许直接给文件名（带扩展名）
    p = os.path.join(spk, key)
    if os.path.isfile(p) and os.path.splitext(p)[1].lower() in _AUDIO_EXTS:
        return p, os.path.basename(p)
    return None


@app.get("/api/voices")
async def list_voices():
    """预置音色清单（前端「语音 → 预置音色」用）。"""
    vs = _voice_catalog()
    return {"count": len(vs), "voices": vs}


# ═══════════════════════════════════════════════════════════════════
# 语音合成
# ═══════════════════════════════════════════════════════════════════

@app.post("/api/tts")
async def text_to_speech(
    text: str = Form(...),
    prompt_audio: UploadFile = File(None),
    voice_key: str = Form(""),       # 预置音色：backend/voices/spk/<key>.wav
    speed: float = Form(1.0),
    volume: float = Form(1.0),
    emotion: str = Form(""),
):
    """语音合成 — IndexTTS2 零样本音色克隆。

    两种给音色的方式，二选一：
      1. voice_key   —— 从本地预置音色库选人（推荐，见 GET /api/voices）
      2. prompt_audio —— 上传自己的参考音频（语音克隆）
    """
    ref: bytes = b""
    ref_name = "prompt.wav"
    ref_label = ""

    if prompt_audio is not None and prompt_audio.filename:
        ref = await prompt_audio.read()
        ref_name = prompt_audio.filename
        ref_label = f"上传音频 {ref_name}"
    elif voice_key.strip():
        hit = _resolve_voice(voice_key)
        if not hit:
            raise HTTPException(404, f"预置音色不存在：{voice_key}（检查 backend/voices/spk/）")
        path, fname = hit
        async with aiofiles.open(path, "rb") as f:
            ref = await f.read()
        ref_name = fname
        ref_label = f"预置音色 {os.path.splitext(fname)[0]}"
    else:
        raise HTTPException(
            400,
            "请选择预置音色（voice_key），或上传一段 5~15 秒的干净人声作为参考音频（prompt_audio）",
        )

    if not ref:
        raise HTTPException(400, f"参考音频为空（{ref_label}）")

    try:
        data = await asyncio.wait_for(
            tts.synthesize(
                text,
                ref,
                prompt_filename=ref_name,
                speed=speed,
                volume=volume,
                emo_text=emotion.strip(),
            ),
            timeout=900,
        )
        fname = await save_to_output(data, "tts", ".wav")
        _broadcast_result("audio", f"/output/{fname}", fname, voice=ref_label, text=text)
        return {"filename": fname, "url": f"/output/{fname}", "voice": ref_label}
    except Exception as e:
        raise HTTPException(500, f"语音合成失败: {e}")


# ── 文件服务 ────────────────────────────────────────────────────────

media_map = {
    ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
    ".mp4": "video/mp4", ".webm": "video/webm",
    ".mp3": "audio/mpeg", ".wav": "audio/wav",
}


@app.api_route("/output/{filename}", methods=["GET", "HEAD"])
async def serve_output(filename: str):
    if not re.search(r"\.(png|jpe?g|webp|mp4|webm|mp3|wav)$", filename, re.I):
        raise HTTPException(404, "Not found")
    path = os.path.join(config.OUTPUT_DIR, filename)
    if not os.path.isfile(path):
        raise HTTPException(404, "File not found")
    ext = os.path.splitext(filename)[1].lower()
    return FileResponse(path, media_type=media_map.get(ext, "application/octet-stream"), filename=filename)


# ── 前端入口 ────────────────────────────────────────────────────────

@app.get("/")
async def index():
    index_path = os.path.join(frontend_dir, "index.html")
    if os.path.isfile(index_path):
        # 开发期单文件前端：禁用缓存，改完刷新即生效（避免浏览器拿旧 HTML 导致新逻辑不生效）
        return FileResponse(
            index_path,
            headers={
                "Cache-Control": "no-cache, no-store, must-revalidate",
                "Pragma": "no-cache",
                "Expires": "0",
            },
        )
    return JSONResponse({
        "name": "AI Media Studio", "version": "0.1.0",
        "message": "Backend running. 打开 /docs 查看 API 文档。",
        "api_docs": "/docs",
    })
