"""IndexTTS2 client — 零样本音色克隆（异步任务式）。

对接局域网 IndexTTS2（172.16.40.175:31234，服务实现为 api_v7_edit.py，接口版本 1.0.6）。
该服务**没有预置音色名**，音色由参考音频驱动，所以 `prompt_audio` 必填。

API 契约（实测）：
1. POST /api/v1/tts/tasks  (multipart/form-data)
     text                 必填
     prompt_audio         必填，文件，参考音色音频（5~15 秒干净人声最佳）
     speed / volume       可选，默认 1.0
     emo_ref_audio        可选，情感参考音频
     emo_text / emo_weight/ emo_vec / target_duration_sec  可选
   同步返回 {"task_id": "...", "status": "pending"}
2. GET  /api/v1/tts/tasks/{task_id}
   → {"status": "pending|processing|completed|failed",
      "result_path": "/k3s/indextts/<uuid>.wav"}   ← 是 MinIO 对象 key，不是音频字节
3. GET  /api/v1/tts/tasks/{task_id}/result
   → {"audio_path": "/k3s/indextts/<uuid>.wav"}    ← 同样是对象 key

所以拿到 result_path 后要自己拼 MinIO 地址下载：
    https://172.16.20.16:9000 + /k3s/indextts/<uuid>.wav
bucket 公开读，但 TLS 是自签证书，必须 verify=False。
"""
import asyncio
import time
import httpx

from . import config


class TTSClient:
    def __init__(self):
        self.base = config.TTS_BASE_URL
        self.media_base = config.TTS_RESULT_BASE

    def set_base_url(self, base: str):
        """运行时切换 TTS 地址。"""
        self.base = base

    async def synthesize(
        self,
        text: str,
        prompt_audio: bytes,
        prompt_filename: str = "prompt.wav",
        speed: float = 1.0,
        volume: float = 1.0,
        emo_text: str = "",
        emo_audio: bytes | None = None,
        emo_weight: float = 0.65,
        poll_interval: float = 2.0,
        timeout: float = 900.0,
    ) -> bytes:
        """提交 TTS 任务 → 轮询 → 从 MinIO 下载音频，返回 WAV bytes。"""
        task_id = await self._create_task(
            text, prompt_audio, prompt_filename, speed, volume,
            emo_text, emo_audio, emo_weight,
        )
        result_path = await self._poll_task(task_id, poll_interval, timeout)
        return await self.download(result_path)

    async def _create_task(self, text, prompt_audio, prompt_filename,
                           speed, volume, emo_text, emo_audio, emo_weight) -> str:
        data = {
            "text": text,
            "speed": str(speed),
            "volume": str(volume),
        }
        if emo_text:
            data["emo_text"] = emo_text
            data["emo_weight"] = str(emo_weight)

        files = {
            "prompt_audio": (prompt_filename or "prompt.wav", prompt_audio, "audio/wav"),
        }
        if emo_audio:
            files["emo_ref_audio"] = ("emo.wav", emo_audio, "audio/wav")

        async with httpx.AsyncClient(timeout=120) as client:
            resp = await client.post(
                f"{self.base}{config.TTS_TASK_CREATE}", data=data, files=files,
            )
            if resp.status_code != 200:
                raise RuntimeError(f"TTS 建任务失败 {resp.status_code}: {resp.text[:300]}")
            body = resp.json()
            task_id = body.get("task_id") or body.get("id") or ""
            if not task_id:
                raise ValueError(f"无法从 TTS 响应中获取 task_id: {body}")
            return task_id

    async def _poll_task(self, task_id: str, interval: float, timeout: float) -> str:
        """轮询 GET /api/v1/tts/tasks/{task_id}，返回 result_path（MinIO 对象 key）。"""
        start = time.time()
        url = f"{self.base}{config.TTS_TASK_STATUS.format(task_id)}"

        async with httpx.AsyncClient(timeout=60) as client:
            while time.time() - start < timeout:
                resp = await client.get(url)
                if resp.status_code != 200:
                    raise RuntimeError(f"TTS 查询失败 {resp.status_code}: {resp.text[:300]}")
                body = resp.json()
                status = str(body.get("status", body.get("state", ""))).lower()

                if status in ("completed", "success", "done", "finished"):
                    result_path = (
                        body.get("result_path")
                        or body.get("audio_path")
                        or (body.get("data") or {}).get("result_path", "")
                    )
                    if not result_path:
                        raise ValueError(f"TTS 完成但响应里没有 result_path: {body}")
                    return result_path

                if status in ("failed", "error"):
                    raise RuntimeError(f"TTS 任务失败: {body.get('message', 'unknown')}")

                await asyncio.sleep(interval)

        raise TimeoutError(f"TTS 任务 {task_id} 超时 ({timeout}s)")

    async def download(self, result_path: str) -> bytes:
        """把 /k3s/xxx.wav 这样的对象 key 拼成 MinIO 地址并下载。

        自签证书，所以 verify=False；result_path 已是完整 URL 时直接使用。
        """
        if result_path.startswith("http://") or result_path.startswith("https://"):
            url = result_path
        else:
            base = (self.media_base or "").rstrip("/")
            if not base:
                raise RuntimeError(
                    f"TTS 返回的是对象 key（{result_path}）而不是完整 URL，"
                    "请在设置里配置 TTS_RESULT_BASE 指向对象存储地址"
                )
            url = base + "/" + result_path.lstrip("/")

        async with httpx.AsyncClient(timeout=120, verify=False) as client:
            resp = await client.get(url)
            if resp.status_code != 200:
                raise RuntimeError(
                    f"下载合成音频失败 {resp.status_code}: {url} "
                    f"（检查 TTS_RESULT_BASE 是否指向 MinIO：{self.media_base}）"
                )
            return resp.content


# Singleton
client = TTSClient()