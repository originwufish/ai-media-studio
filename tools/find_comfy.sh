#!/bin/bash
# 在 szf_minimax 容器里找 ComfyUI 主进程（监听 8188 的 main.py）
for p in /proc/[0-9]*; do
  pid=${p#/proc/}
  c=$(tr '\0' ' ' < "$p/cmdline" 2>/dev/null)
  if echo "$c" | grep -q "main.py"; then
    echo "$pid $c" | head -c 300
    echo
  fi
done
