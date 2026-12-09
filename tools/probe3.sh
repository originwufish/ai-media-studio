#!/bin/bash
echo "=== tmux 会话 ==="
tmux ls 2>&1 | head -5
echo "=== screen 会话 ==="
screen -ls 2>&1 | head -5
echo "=== 主进程 3547928 的父进程与启动方式 ==="
cat /proc/3547928/status 2>/dev/null | grep -E "PPid|Name"
PPID=$(grep PPid /proc/3547928/status 2>/dev/null | awk '{print $2}')
echo "parent: $PPID"
tr '\0' ' ' < /proc/$PPID/cmdline 2>/dev/null | head -c 200
echo
echo "=== 主进程的 stdout 指向 ==="
ls -la /proc/3547928/fd/1 2>/dev/null
ls -la /proc/3547928/fd/2 2>/dev/null
