#!/bin/bash
echo "=== comfyui.log 最后修改时间 ==="
ls -la /workspace/comfyui.log /workspace/start.log 2>/dev/null

echo "=== /workspace/comfyui.log 最近 200 行里的 VHS/ffmpeg/error ==="
tail -200 /workspace/comfyui.log 2>/dev/null | grep -iE "VHS|ffmpeg|error|warn|mp4|VideoCombine|stream|skip|save" | tail -40

echo "=== start.log 同样过滤 ==="
tail -200 /workspace/start.log 2>/dev/null | grep -iE "VHS|ffmpeg|error|warn|mp4|VideoCombine|stream|skip|save" | tail -40

echo "=== 00380 相关行（全日志搜）==="
grep -a "00380" /workspace/comfyui.log 2>/dev/null | tail -10
