"""ComfyUI API client — 使用 ComfyUI 标准 REST API。

ComfyUI 原项目：https://github.com/comfyanonymous/ComfyUI

本客户端对接局域网 szf_minimax 容器内的 ComfyUI 0.39.0（172.16.40.175:31002）。

所有 workflow 文件都是 **ComfyUI API 格式**：
    {
        "node_id": {
            "class_type": "KSampler",
            "inputs": { "seed": 42, "steps": 30, ... }
        },
        ...
    }

直接 POST /prompt 提交，无需格式转换。

使用的 ComfyUI 标准接口：
  POST /prompt          提交 workflow → prompt_id
  GET  /history/{id}    查询执行结果（含输出文件）
  GET  /view            下载输出文件
  POST /upload/image    上传参考图/视频
  GET  /system_stats    健康检查
  WS   /ws              实时进度
"""
import asyncio
import json
import os
import time
import uuid
import httpx
import websockets

from . import config


class ComfyUIClient:
    def __init__(self):
        self.base = config.COMFYUI_BASE_URL
        self.ws_url = config.COMFYUI_WS_URL
        self.client_id = uuid.uuid4().hex

    def set_base_url(self, base: str):
        """运行时切换 ComfyUI 地址。"""
        self.base = base
        # WebSocket URL: http→ws, 同端口
        self.ws_url = base.replace("http://", "ws://") + "/ws"

    def load_workflow(self, filename: str) -> dict:
        """加载 API 格式 workflow JSON。"""
        path = os.path.join(config.WORKFLOW_DIR, filename)
        if not os.path.isfile(path):
            raise FileNotFoundError(f"Workflow 文件不存在: {path}")
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)

    # ── 提交 ───────────────────────────────────────────────────────

    async def submit(self, workflow: dict) -> str:
        """POST /prompt → prompt_id"""
        payload = {"prompt": workflow, "client_id": self.client_id}
        async with httpx.AsyncClient(timeout=60) as client:
            resp = await client.post(f"{self.base}/prompt", json=payload)
            resp.raise_for_status()
            data = resp.json()
            if "error" in data:
                raise ValueError(f"ComfyUI 提交失败: {json.dumps(data['error'], ensure_ascii=False)}")
            return data["prompt_id"]

    # ── 等待完成 ───────────────────────────────────────────────────

    async def get_history(self, prompt_id: str) -> dict:
        """GET /history/{prompt_id}"""
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.get(f"{self.base}/history/{prompt_id}")
            resp.raise_for_status()
            return resp.json()

    async def get_history_recent(self, max_items: int = 10) -> dict:
        """GET /history?max_items=N — 最近 N 条历史（按 prompt_id 索引）。"""
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.get(f"{self.base}/history", params={"max_items": max_items})
            resp.raise_for_status()
            return resp.json()

    async def wait_for_completion(self, prompt_id: str, timeout: int = 900,
                                  on_event=None, on_executed=None) -> dict:
        """WebSocket 监听直到 prompt 完成，返回 history。

        on_event: 可选回调，每个 WS 消息都会调用 on_event(msg_dict)，
        用于把 progress_state / progress 等事件转发给前端。
        on_executed: 可选回调，executed 事件时调用 on_executed(output_dict)，
        视频任务用它实时捕获 VHS_VideoCombine 的输出文件信息
        （参考 api_think_1.py：不依赖 history，history 里偶发缺视频输出）。
        """
        uri = f"{self.ws_url}?clientId={self.client_id}"
        start = time.time()
        exec_done = None  # 本 prompt 的 executed output

        while time.time() - start < timeout:
            try:
                async with websockets.connect(uri, ping_interval=20) as ws:
                    while time.time() - start < timeout:
                        try:
                            raw = await asyncio.wait_for(ws.recv(), timeout=15)
                        except asyncio.TimeoutError:
                            # WS 静默时顺手查一次 history：万一 execution_success
                            # 这帧丢了（重连/丢包），不至于干等到 30 分钟超时
                            try:
                                h = await self.get_history(prompt_id)
                            except Exception:
                                h = {}
                            pdata = h.get(prompt_id) if isinstance(h, dict) else None
                            if pdata and (pdata.get("outputs") or {}) \
                                    and (pdata.get("status", {}) or {}).get("status_str") == "success":
                                return h
                            continue

                        msg = json.loads(raw)
                        msg_type = msg.get("type", "")
                        data = msg.get("data", {})
                        pid = data.get("prompt_id", "")

                        # 只转发本 prompt 的事件：ComfyUI 的 WS 是全局的，别的任务
                        # （例如另一个标签页/上一轮残留）的事件会把前端进度条顶到 100%
                        if pid and pid != prompt_id:
                            continue

                        # 转发进度相关事件（progress_state/progress/executed 等）
                        if on_event and msg_type in (
                            "progress", "progress_state", "executed",
                            "execution_start", "executing", "execution_success",
                        ):
                            try:
                                ret = on_event(msg)
                                if asyncio.iscoroutine(ret):
                                    await ret
                            except Exception:
                                pass

                        if msg_type == "executed" and on_executed:
                            try:
                                out = on_executed(data.get("output", {}))
                                if asyncio.iscoroutine(out):
                                    out = await out
                                if out:
                                    exec_done = out
                            except Exception:
                                pass

                        if msg_type == "execution_success":
                            # 等 VHS_VideoCombine 的 executed 事件落地（它通常最后执行）
                            await asyncio.sleep(2.0)
                            history = await self.get_history(prompt_id)
                            if exec_done and prompt_id in history:
                                history[prompt_id]["__executed_output__"] = exec_done
                            return history

                        elif msg_type == "execution_error":
                            error = data.get("exception_message", "unknown")
                            node = data.get("node_type", "unknown")
                            raise RuntimeError(f"ComfyUI 节点 {node} 错误: {error}")

            except (websockets.ConnectionClosed, ConnectionError, OSError):
                await asyncio.sleep(1)
                continue
            except RuntimeError:
                raise
            except Exception:
                await asyncio.sleep(1)
                continue

        # 超时后尝试直接查 history
        try:
            history = await self.get_history(prompt_id)
            if history:
                if exec_done and prompt_id in history:
                    history[prompt_id]["__executed_output__"] = exec_done
                return history
        except Exception:
            pass
        raise TimeoutError(f"ComfyUI prompt {prompt_id} 超时 ({timeout}s)")

    # ── 文件操作 ───────────────────────────────────────────────────

    async def fetch_file(self, filename: str, subfolder: str = "", folder_type: str = "output") -> bytes:
        """GET /view — 下载输出文件。"""
        params = {"filename": filename, "subfolder": subfolder, "type": folder_type}
        async with httpx.AsyncClient(timeout=120) as client:
            resp = await client.get(f"{self.base}/view", params=params)
            resp.raise_for_status()
            return resp.content

    async def upload_image(self, filename: str, data: bytes, content_type: str = "image/png") -> str:
        """POST /upload/image — 上传图片，返回文件名。"""
        async with httpx.AsyncClient(timeout=60) as client:
            resp = await client.post(
                f"{self.base}/upload/image",
                files={"image": (filename, data, content_type)},
                data={"overwrite": "true"},
            )
            resp.raise_for_status()
            return resp.json().get("name", filename)

    # ── 输出提取 ───────────────────────────────────────────────────

    VIDEO_EXTS = (".mp4", ".webm", ".mov", ".mkv", ".avi")

    @staticmethod
    def _is_temp(item: dict) -> bool:
        """PreviewImage 等预览节点写的是 temp/ 下的临时图，不能当最终结果。"""
        if str(item.get("type", "output")).lower() == "temp":
            return True
        return str(item.get("filename", "")).startswith("ComfyUI_temp_")

    def extract_output(self, history: dict) -> dict:
        """从 history 中提取输出文件信息。

        分三轮扫描，**节点顺序无关**（MiniMax workflow 里 PreviewImage 节点
        排在 VHS_VideoCombine 前面，按节点顺序取会先撞上临时预览 PNG）：

          1) 只取 videos/gifs/animated/motion 这些视频字段
          2) 任意字段里扩展名为视频、且不是 temp 的文件
          3) 都找不到才回退到 images（同样排除 temp）

        最终 mp4 落在容器的 /workspace/ComfyUI/output 下（type=output）。
        """
        def _pick(node_out: dict, keys) -> dict | None:
            for key in keys:
                for item in node_out.get(key) or []:
                    if not isinstance(item, dict) or not item.get("filename"):
                        continue
                    if self._is_temp(item):
                        continue
                    return {
                        "filename": item["filename"],
                        "subfolder": item.get("subfolder", ""),
                        "type": item.get("type", "output"),
                    }
            return None

        video_keys = ("videos", "video", "gifs", "animated", "motion")
        image_keys = ("images", "image")
        image_fallback = None

        for pdata in history.values():
            outputs = pdata.get("outputs") or {}

            # 第 1 轮：明确的视频输出字段
            for node_out in outputs.values():
                v = _pick(node_out, video_keys)
                if v:
                    return v

            # 第 2 轮：任意字段中扩展名是视频的文件
            for node_out in outputs.values():
                for val in node_out.values():
                    if not isinstance(val, list) or not val or not isinstance(val[0], dict):
                        continue
                    if self._is_temp(val[0]):
                        continue
                    if str(val[0].get("filename", "")).lower().endswith(self.VIDEO_EXTS):
                        return {
                            "filename": val[0]["filename"],
                            "subfolder": val[0].get("subfolder", ""),
                            "type": val[0].get("type", "output"),
                        }

            # 第 3 轮：图片兜底（文生图/图生图这类没有视频输出）
            if image_fallback is None:
                for node_out in outputs.values():
                    img = _pick(node_out, image_keys)
                    if img:
                        image_fallback = img
                        break

        if image_fallback:
            return image_fallback
        raise ValueError("未在 history 中找到输出文件")

    # ── 参数注入 ───────────────────────────────────────────────────

    def apply_overrides(self, workflow: dict, overrides: dict):
        """在 API 格式 workflow 中注入参数。
        
        overrides 格式（与 api_think_1.py 的 WORKFLOW_CONFIG 对应）：
        {
            "prompt_node": {"node_id": "input_name"},       # 提示词
            "negative_node": {"node_id": "input_name"},     # 反向提示词
            "width_height_node": {"node_id": ["w", "h"]},   # 宽高
            "seed_node": {"node_id": "seed"},               # 种子
            "batch_node": {"node_id": "batch_size"},        # 批量
            "image_node": {"node_id": "image"},             # 参考图
            "duration_node": {"node_id": "value"},          # 时长
        }
        
        简化版：直接按 node_id.input_name 覆盖
        如 {"57:27.text": "new prompt", "57:13.width": 1024}
        """
        for key, value in overrides.items():
            # 格式: "node_id.input_name" 或 "node_id"（直接覆盖整个 inputs）
            if "." in key:
                node_id, input_name = key.rsplit(".", 1)
                if node_id in workflow:
                    workflow[node_id]["inputs"][input_name] = value
            else:
                if key in workflow:
                    workflow[key]["inputs"] = value

    # ── 完整生成流程 ───────────────────────────────────────────────

    async def generate(
        self,
        workflow_file: str,
        overrides: dict | None = None,
        timeout: int = 900,
        on_event=None,
        on_executed=None,
    ) -> dict:
        """完整生成：加载 → 注入参数 → 提交 → 等待 → 提取 → 下载。

        Args:
            workflow_file: workflow JSON 文件名
            overrides: {"node_id.input_name": value} 格式的参数覆盖
            timeout: 超时秒数
            on_event: 可选回调，WS 事件转发（进度广播用）
            on_executed: 可选回调，executed 事件时捕获输出（视频 mp4 兜底用）
        """
        workflow = self.load_workflow(workflow_file)

        if overrides:
            self.apply_overrides(workflow, overrides)

        prompt_id = await self.submit(workflow)
        # 入队成功即广播 submitted（含 prompt_id）：前端据此认领本次任务、过滤进度事件
        if on_event:
            try:
                on_event({"type": "submitted", "data": {"prompt_id": prompt_id}})
            except Exception:
                pass
        history = await self.wait_for_completion(
            prompt_id, timeout, on_event=on_event, on_executed=on_executed)
        output_info = self.extract_output(history)

        data = await self.fetch_file(
            output_info["filename"],
            output_info.get("subfolder", ""),
            output_info.get("type", "output"),
        )
        output_info["data"] = data
        output_info["prompt_id"] = prompt_id
        return output_info


# Singleton
client = ComfyUIClient()
