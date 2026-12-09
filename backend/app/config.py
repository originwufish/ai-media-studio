import os

# ── 自动加载项目根目录的 .env ─────────────────────────────────────────
_env_file = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".env"))
if os.path.isfile(_env_file):
    with open(_env_file, encoding="utf-8") as _f:
        for _line in _f:
            _line = _line.strip()
            if _line and not _line.startswith("#") and "=" in _line:
                _k, _v = _line.split("=", 1)
                os.environ.setdefault(_k.strip(), _v.strip())

# ── ComfyUI (szf_minimax 容器) ──────────────────────────────────────
# 容器 szf_minimax: 31002→8188(ComfyUI), 30016→8888(API), 30018→8890(API)
# ComfyUI 原项目: https://github.com/comfyanonymous/ComfyUI
# 使用 ComfyUI 标准 REST API:
#   POST /prompt          提交 API 格式 workflow → prompt_id
#   GET  /history/{id}    查询执行结果
#   GET  /view            获取输出文件
#   POST /upload/image    上传图片
#   GET  /system_stats    系统状态
#   WS   /ws              WebSocket 实时进度
COMFYUI_HOST = os.getenv("COMFYUI_HOST", "172.16.40.175")
COMFYUI_PORT = os.getenv("COMFYUI_PORT", "31002")
COMFYUI_WS_PORT = os.getenv("COMFYUI_WS_PORT", "31002")
COMFYUI_BASE_URL = f"http://{COMFYUI_HOST}:{COMFYUI_PORT}"
COMFYUI_WS_URL = f"ws://{COMFYUI_HOST}:{COMFYUI_WS_PORT}/ws"

# ── IndexTTS2 (K8s pod) ─────────────────────────────────────────────
# IndexTTS 原项目: https://github.com/index-tts/index-tts
TTS_HOST = os.getenv("TTS_HOST", "172.16.40.175")
TTS_PORT = os.getenv("TTS_PORT", "31234")
TTS_BASE_URL = f"http://{TTS_HOST}:{TTS_PORT}"
TTS_TASK_CREATE = "/api/v1/tts/tasks"
TTS_TASK_STATUS = "/api/v1/tts/tasks/{}"
# IndexTTS2 合成完会把 wav 传到 MinIO，返回的是对象 key（/k3s/indextts/xxx.wav），
# 需要用这个地址拼成可下载 URL。bucket 公开读，TLS 为自签证书。
TTS_RESULT_BASE = os.getenv("TTS_RESULT_BASE", "https://172.16.20.16:9000")

# ── 预置音色库（backend/voices/ 下：voices.json 显示名映射 + spk/*.wav 参考音频）──
# IndexTTS2 本身没有音色表，所谓"选音色"= 选一段参考音频，这里做本地音色库
VOICES_DIR = os.getenv("VOICES_DIR", os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "voices")))
VOICES_SPK_DIR = os.path.join(VOICES_DIR, "spk")

# ── Workflow 文件（backend/workflows/ 下，从 szf_minimax 容器拉取的 API 格式 JSON）──
# 与 api_think_1.py 中 WORKFLOW_CONFIG 一一对应
WORKFLOW_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "workflows"))
OUTPUT_DIR = os.getenv("OUTPUT_DIR", os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "output")))

# 图片 — 文生图
WORKFLOW_ZIMAGE = os.getenv("WORKFLOW_ZIMAGE", "image_z_image_turbo_api.json")
WORKFLOW_QWEN_T2I = os.getenv("WORKFLOW_QWEN_T2I", "qwen_image_2.1_t2i_api.json")
# 图片 — 图生图
WORKFLOW_QWEN_I2I = os.getenv("WORKFLOW_QWEN_I2I", "qwen_image_2.1_i2i_api.json")
# 视频（文生视频 + 图生视频 共用同一个 workflow）
WORKFLOW_MINIMAX = os.getenv("WORKFLOW_MINIMAX", "Minimax_all_enhance.json")
# 音乐
WORKFLOW_ACE = os.getenv("WORKFLOW_ACE", "audio_ace_step_1_5_checkpoint.json")
