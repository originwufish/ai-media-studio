#!/bin/bash
# 在 szf_minimax 容器里排查 VHS_VideoCombine 不写 mp4 的问题
echo "=== 1. 找 comfyui.log 真实位置 ==="
find /workspace -maxdepth 3 -name "comfyui.log" 2>/dev/null | head -3
find /workspace -maxdepth 3 -name "start.log" 2>/dev/null | head -3

echo "=== 2. 输出目录最近的 mp4（按时间倒序）==="
find /workspace/ComfyUI/output -name "*.mp4" -newermt "1 hour ago" -exec ls -la {} \; 2>/dev/null | head -10

echo "=== 3. 最近日志里的 VHS/ffmpeg/error ==="
LOG=$(find /workspace -maxdepth 3 -name "comfyui.log" 2>/dev/null | head -1)
if [ -n "$LOG" ]; then
  echo "log file: $LOG"
  tail -300 "$LOG" | grep -iE "VHS|ffmpeg|error|warn|mp4|VideoCombine|stream" | tail -40
else
  echo "(no comfyui.log found, try start.log)"
  SLOG=$(find /workspace -maxdepth 3 -name "start.log" 2>/dev/null | head -1)
  [ -n "$SLOG" ] && tail -300 "$SLOG" | grep -iE "VHS|ffmpeg|error|warn|mp4" | tail -40
fi

echo "=== 4. 节点 387 所在 workflow 的 VHS_VideoCombine 配置 ==="
grep -l "VHS_VideoCombine" /workspace/workflow/api/*.json 2>/dev/null | head -3
