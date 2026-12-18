# 把后端的默认 workflow 清单与节点映射导出成前端可直接读取的静态 JSON
# 用途：GitHub Pages 版没有后端时，设置页也要能看到「Workflow 文件」和「节点映射」
# 用法（仓库根目录）：python scripts\gen-static-settings.py
import json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BACKEND = os.path.join(ROOT, "backend")
sys.path.insert(0, BACKEND)

from app.main import DEFAULT_CONFIG  # noqa: E402

wf_dir = os.path.join(BACKEND, "workflows")
files = []
if os.path.isdir(wf_dir):
    for name in sorted(os.listdir(wf_dir)):
        if name.lower().endswith(".json"):
            files.append({"name": name, "size": os.path.getsize(os.path.join(wf_dir, name))})

data = {
    "source": "backend/app/main.py DEFAULT_CONFIG",
    "workflows": DEFAULT_CONFIG.get("workflows", {}),
    "files": files,
}

out_dir = os.path.join(ROOT, "frontend", "public", "static")
os.makedirs(out_dir, exist_ok=True)
out = os.path.join(out_dir, "settings.json")
with open(out, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=1)
print(f"写出 {out}：{len(data['workflows'])} 组节点映射，{len(files)} 个 workflow 文件")
