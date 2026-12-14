# ─────────────────────────────────────────────────────────────
# AI Media Studio · 生产镜像
# build context = 仓库根目录（docker-compose.yml 已按此配置）
#
# 注意：容器内保持与仓库一致的目录层级（/app/backend/app、
# /app/frontend/dist），因为 config.py / server.py 用 __file__ 的
# ../.. 推导 voices、workflows、frontend 路径。
#
# 基础镜像可用 build-arg 覆盖，便于内网 / 加速源离线构建：
#   docker compose build --build-arg NODE_IMAGE=docker.1ms.run/library/node:20-slim \
#                        --build-arg PYTHON_IMAGE=docker.1ms.run/library/python:3.11-slim
# ─────────────────────────────────────────────────────────────

ARG NODE_IMAGE=node:20-slim
ARG PYTHON_IMAGE=python:3.11-slim

# ── 阶段 1：构建前端（Vite → 静态包）────────────────────────────
FROM ${NODE_IMAGE} AS frontend

WORKDIR /fe
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm install
COPY frontend/ ./
RUN npm run build

# ── 阶段 2：运行（FastAPI + 构建产物）───────────────────────────
FROM ${PYTHON_IMAGE}

WORKDIR /app
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# 保持仓库层级：/app/backend/app + /app/frontend
COPY backend ./backend
COPY frontend ./frontend
COPY --from=frontend /fe/dist ./frontend/dist

ENV OUTPUT_DIR=/app/backend/output \
    VOICES_DIR=/app/backend/voices

RUN mkdir -p /app/backend/output
WORKDIR /app/backend
EXPOSE 8080

# server.py 优先服务 frontend/dist（带 hash 的构建产物），并保留 main.py 的全部路由
CMD ["uvicorn", "app.server:server", "--factory", "--host", "0.0.0.0", "--port", "8080"]
