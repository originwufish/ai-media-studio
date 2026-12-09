#!/usr/bin/env bash
# AI Media Studio — 一键启动脚本
set -e

cd "$(dirname "$0")"

# 检查 .env
if [ ! -f .env ]; then
    echo "=== 首次启动，创建 .env ==="
    cp .env.example .env
    echo ""
    echo "请编辑 .env 文件，确认 ComfyUI 和 TTS 的地址：\n"
    cat .env
    echo ""
    read -p "按回车继续（或 Ctrl+C 取消）..."
fi

echo "=== 启动 AI Media Studio ==="
docker compose up -d --build

echo ""
echo "✅ 启动完成！"
echo "   WebUI:     http://localhost:${WEB_PORT:-8080}"
echo "   API Docs:  http://localhost:${WEB_PORT:-8080}/docs"
echo "   Health:    http://localhost:${WEB_PORT:-8080}/api/health"
echo ""
echo "   停止:      docker compose down"
echo "   日志:      docker compose logs -f"
