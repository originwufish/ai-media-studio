#!/usr/bin/env python3
# 查最近 history：找 16:35 (00380) 那次 prompt，打印节点 387 的 outputs
import json, urllib.request

import os
PORT = os.environ.get("CPORT", "8188")
BASE = "http://127.0.0.1:" + PORT
print("BASE:", BASE)

def get(path):
    with urllib.request.urlopen(BASE + path, timeout=30) as r:
        return json.loads(r.read().decode())

hist = get("/history?max_items=20")
for pid, entry in hist.items():
    ts = entry.get("prompt_time") or entry.get("timestamp")
    out = entry.get("outputs", {})
    # 找节点 387 的输出
    n387 = out.get("387", {})
    gifs = n387.get("gifs") or n387.get("videos") or []
    prefix_hit = "H3_Ref2VA" in str(n387)
    print("pid:", pid[:12], "ts:", ts, "node387_outputs:", json.dumps(n387, ensure_ascii=False)[:400], "prefix_hit:", prefix_hit)
    if prefix_hit:
        print("  full entry keys:", list(entry.keys()))
        print("  status:", json.dumps(entry.get("status", {}), ensure_ascii=False)[:300])
        print("  prompt field:", json.dumps(entry.get("prompt", {}) if isinstance(entry.get("prompt"), (str, dict)) else "", ensure_ascii=False)[:200])
        # 打印完整 387
        print("  node387 FULL:", json.dumps(n387, ensure_ascii=False, indent=1)[:1500])
