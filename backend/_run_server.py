import sys, os
os.chdir(r"D:\01-开发服务\2026-11\githun项目精选\ai-media-studio\backend")
sys.stdout = open("uvicorn.log", "a", buffering=1, encoding="utf-8", errors="replace")
sys.stderr = open("uvicorn.err.log", "a", buffering=1, encoding="utf-8", errors="replace")
sys.path.insert(0, r"D:\01-开发服务\2026-11\githun项目精选\ai-media-studio\backend")
from app.server import server

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(server(), host="127.0.0.1", port=8080, log_level="info")
