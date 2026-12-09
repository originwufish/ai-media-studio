#!/bin/bash
# 找 pts/18 的持有者 + 最近的日志
echo "=== pts/18 holders ==="
for p in /proc/[0-9]*; do
  pid=$(basename $p)
  if ls -l $p/fd 2>/dev/null | grep -q "/dev/pts/18"; then
    echo "$pid: $(cat $p/comm 2>/dev/null) ppid=$(awk '{print $4}' $p/stat 2>/dev/null)"
  fi
done | head -15
echo
echo "=== /workspace 最近 8 个 log ==="
ls -lat /workspace/*.log 2>/dev/null | head -8
echo
echo "=== ComfyUI 进程父链 ==="
pid=3547928
for i in 1 2 3 4; do
  [ "$pid" = "0" ] && break
  comm=$(cat /proc/$pid/comm 2>/dev/null)
  cmd=$(tr '\0' ' ' < /proc/$pid/cmdline 2>/dev/null | cut -c1-100)
  ppid=$(awk '{print $4}' /proc/$pid/stat 2>/dev/null)
  tty=$(ls -l /proc/$pid/fd/1 2>/dev/null | awk '{print $NF}')
  echo "pid=$pid comm=$comm tty=$tty ppid=$ppid cmd=$cmd"
  pid=$ppid
done
