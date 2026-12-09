"""诊断：直接调 /api/video/generate（用 bytes 输出，避免编码问题）。"""
import httpx, time, sys

out = sys.stdout
def w(s):
    out.write(s + "\n")
    out.flush()

data = {
    "mode": "text2vid",
    "prompt": "一只白色小猫在草地上奔跑，阳光明媚",
    "duration": 6,
    "aspect_ratio": "auto",
    "resolution": "1K",
}
t0 = time.time()
try:
    with httpx.Client(timeout=1860) as c:
        with c.stream("POST", "http://127.0.0.1:8080/api/video/generate", data=data) as r:
            w(f"status: {r.status_code}")
            body = r.read().decode("utf-8", "replace")
            w(f"body: {body[:2000]}")
except Exception as e:
    w(f"client error after {time.time()-t0:.0f}s: {type(e).__name__} {e}")
