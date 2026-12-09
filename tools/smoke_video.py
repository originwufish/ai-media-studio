"""直接跑烟雾测试（在 job 的 pwsh 进程内执行，输出直接进 job 日志）。"""
import asyncio, json, sys, uuid, os
sys.path.insert(0, r"D:\01-开发服务\2026-11\githun项目精选\ai-media-studio\backend")
from app import config
from app.comfyui_client import client as comfy

async def main():
    wf = comfy.load_workflow(config.WORKFLOW_MINIMAX)
    prefix = wf["387"]["inputs"].get("filename_prefix", "H3_Ref2VA")
    executed_video = {}

    def on_event(msg):
        t = msg.get("type")
        if t == "progress":
            print("  progress", msg["data"].get("value"), "/", msg["data"].get("max"), flush=True)

    def on_executed(output):
        for key in ("videos", "gifs", "animated", "motion"):
            items = output.get(key) or []
            if items and str(items[0].get("filename", "")).startswith(prefix):
                executed_video.update(items[0])
                print("  CAPTURED executed:", items[0].get("filename"), flush=True)
                break

    print("submitting ...", flush=True)
    import time
    t0 = time.time()
    result = await comfy.generate(
        config.WORKFLOW_MINIMAX,
        overrides={"83.text": "一只白色小猫在草地上奔跑，阳光明媚", "84.value": 6},
        timeout=1800, on_event=on_event, on_executed=on_executed,
    )
    dt = time.time() - t0
    data = result.pop("data")
    print(f"done in {dt:.0f}s", flush=True)
    print("extracted:", {k: result.get(k) for k in ("filename", "subfolder", "type")}, flush=True)
    print("data head:", data[:12].hex(), "len:", len(data), flush=True)
    print("executed_video:", executed_video, flush=True)

    is_mp4 = data[4:8] == b"ftyp"
    print("is_mp4:", is_mp4, flush=True)

    out_dir = config.OUTPUT_DIR
    os.makedirs(out_dir, exist_ok=True)

    if is_mp4:
        fname = f"smoke_{uuid.uuid4().hex[:8]}.mp4"
        with open(os.path.join(out_dir, fname), "wb") as f:
            f.write(data)
        print("saved:", fname, flush=True)
    else:
        # 兜底链：executed 捕获 → 最近 history 按前缀
        fb_bytes = None
        if executed_video.get("filename"):
            fb_bytes = await comfy.fetch_file(executed_video["filename"], executed_video.get("subfolder", ""), "output")
            print("fallback via executed capture", flush=True)
        else:
            hist = await comfy.get_history_recent(10)
            for pdata in hist.values():
                for node_out in pdata.get("outputs", {}).values():
                    for key in ("videos", "gifs", "animated", "motion"):
                        for item in node_out.get(key) or []:
                            if str(item.get("filename", "")).startswith(prefix):
                                fb_bytes = await comfy.fetch_file(item["filename"], item.get("subfolder", ""), "output")
                                print("fallback via history scan:", item["filename"], flush=True)
        if fb_bytes:
            is_mp4b = fb_bytes[4:8] == b"ftyp"
            print("fallback is_mp4:", is_mp4b, "len:", len(fb_bytes), flush=True)
            if is_mp4b:
                fname = f"smoke_fb_{uuid.uuid4().hex[:8]}.mp4"
                with open(os.path.join(out_dir, fname), "wb") as f:
                    f.write(fb_bytes)
                print("saved:", fname, flush=True)
        else:
            print("NO fallback found", flush=True)

asyncio.run(main())
