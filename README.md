# AI Media Studio

**Docker 一键拉起的本地 AI 音视频生成工作台。数据不出内网，WebUI 内自助配置。**

<p align="center">
  <img src="docs/demo.gif" alt="Demo" width="800" />
</p>

<p align="center">
  <a href="https://github.com/comfyanonymous/ComfyUI"><img src="https://img.shields.io/badge/Powered%20by-ComfyUI-blue" alt="ComfyUI" /></a>
  <a href="https://github.com/index-tts/index-tts"><img src="https://img.shields.io/badge/TTS-IndexTTS2-green" alt="IndexTTS" /></a>
  <a href="https://www.docker.com/"><img src="https://img.shields.io/badge/Docker-Ready-blueviolet" alt="Docker" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow" alt="License" /></a>
</p>

## 功能

| 功能 | 引擎 | 说明 |
|------|------|------|
| 文生图 | Z-Image-Turbo / Qwen Image 2.1 | 双模型可选，WebUI 内切换 |
| 图生图 | Qwen Image 2.1 | 最多 10 张参考图 |
| 文生视频 / 图生视频 | MiniMax H3 | 4-30 秒，单图/首尾帧/全能参考 |
| 文生音乐 | ACE-Step 1.5 | 支持自定义时长/BPM/调式 |
| 语音合成 | IndexTTS2 | 零样本克隆，上传 5~15 秒参考音频定音色 |

## 架构

```
┌─────────────────────────────────────────────────────────┐
│  本容器 (FastAPI + WebUI :8080)                          │
│                                                          │
│  ┌──────────────────────────────────────────────────┐   │
│  │  WebUI                                            │   │
│  │  图片 / 视频 / 音乐 / 语音 / ⚙ 设置               │   │
│  │                                                   │   │
│  │  设置页可配置：                                    │   │
│  │   • ComfyUI / TTS 服务地址（保存即生效，不重启）   │   │
│  │   • 每个 workflow 的 node_id 映射                  │   │
│  │   • 上传/查看 workflow JSON 文件                  │   │
│  └──────────────────────────────────────────────────┘   │
│           │                                              │
│           │ ComfyUI 标准 API (POST /prompt, /view, /ws)  │
│           ▼                                              │
│  ┌──────────────────┐      ┌─────────────────────────┐  │
│  │  ComfyUI 服务     │      │  IndexTTS2 服务          │  │
│  │  任意 IP:端口     │      │  任意 IP:端口            │  │
│  │  (GPU 机器)       │      │  (K8s pod / 容器)        │  │
│  └──────────────────┘      └─────────────────────────┘  │
└─────────────────────────────────────────────────────────┘
```

**两个离线服务**（本工作台只调它们的 HTTP API，不依赖任何自定义接口）：
- **ComfyUI**：[comfyanonymous/ComfyUI](https://github.com/comfyanonymous/ComfyUI) — 图片/视频/音乐生成
- **IndexTTS2**：[index-tts/index-tts](https://github.com/index-tts/index-tts) — 语音合成（`POST /api/v1/tts/tasks` 异步任务式 API）

## 快速开始

### 前置条件

- Docker + Docker Compose
- 一台跑着 **ComfyUI** 的 GPU 机器（含所需模型 + 自定义节点）
- 一个 **IndexTTS2**（或兼容的 TTS）服务

### 启动

```bash
git clone https://github.com/yourname/ai-media-studio.git
cd ai-media-studio

# 默认配置已指向 172.16.40.175（ComfyUI :31002, TTS :31234）
# 如果你的地址不同，直接在 WebUI 的 ⚙ 设置页改，保存即生效
docker compose up -d --build

# 打开 http://localhost:8080
```

### 首次使用

1. 打开 WebUI → **⚙ 设置**
2. 确认/修改 ComfyUI 和 TTS 的服务地址 → 保存 → 点「测试连接」
3. 确认 `backend/workflows/` 下的 workflow 文件与你的 ComfyUI 环境匹配（可上传替换）
4. 如果 node_id 对不上，在「节点映射」表里改（格式：`node_id.input_name`）
5. 回到图片/视频/音乐/语音 Tab 开始生成

## 对接你自己的环境

只需要提供 3 样东西：

| # | 提供什么 | 放哪 |
|---|---------|------|
| 1 | ComfyUI 服务地址 | WebUI ⚙ 设置页（或 `.env`） |
| 2 | Workflow JSON 文件（ComfyUI API 格式） | WebUI 上传，或放 `backend/workflows/` |
| 3 | TTS 服务地址 | WebUI ⚙ 设置页（或 `.env`） |

Workflow JSON 的导出方法：ComfyUI WebUI 中打开你的工作流 → 菜单 → **Export (API)** → 保存 JSON。

## API

完整文档在 `/docs`（FastAPI Swagger UI）。所有图片/视频/音乐接口都通过 **ComfyUI 标准 API** 提交，不依赖容器内自定义接口。

```bash
# 文生图（Z-Image / Qwen 2.1）
curl -X POST http://localhost:8080/api/image/text2img \
  -F "prompt=a cat on a windowsill, sunset" \
  -F "model=z-image" -F "width=1024" -F "height=1024"

# 图生图（Qwen 2.1）
curl -X POST http://localhost:8080/api/image/img2img \
  -F "file=@ref.png" -F "prompt=enhance details"

# 文生视频（MiniMax H3）
curl -X POST http://localhost:8080/api/video/text2vid \
  -F "prompt=a drone flying over mountains" -F "duration=8"

# 图生视频
curl -X POST http://localhost:8080/api/video/img2vid \
  -F "file=@first_frame.png" -F "prompt=the scene comes alive"

# 文生音乐（ACE-Step 1.5）
curl -X POST http://localhost:8080/api/music/text2music \
  -F "prompt=upbeat jazz, piano and saxophone"

# 语音合成（IndexTTS2，参考音频必填）
curl -X POST http://localhost:8080/api/tts \
  -F "text=你好，欢迎使用 AI Media Studio" \
  -F "prompt_audio=@ref_voice.wav"

# 运行时配置
curl http://localhost:8080/api/config
curl -X POST http://localhost:8080/api/config \
  -H "Content-Type: application/json" \
  -d '{"comfyui_host":"10.0.0.5","comfyui_port":8188}'

# workflow 文件管理
curl http://localhost:8080/api/workflows
curl -X POST http://localhost:8080/api/workflows/upload -F "file=@my_workflow.json"
```

## Workflow 文件

`backend/workflows/` 下预置 5 个 ComfyUI API 格式 workflow：

| 文件 | 模型 | 功能 |
|------|------|------|
| `image_z_image_turbo_api.json` | Z-Image-Turbo | 文生图（快速光影人像） |
| `qwen_image_2.1_t2i_api.json` | Qwen Image 2.1 | 文生图（强约束构图/文字） |
| `qwen_image_2.1_i2i_api.json` | Qwen Image 2.1 | 图生图（最多10张参考图） |
| `Minimax_all_enhance.json` | MiniMax H3 | 文/图生视频（多合一） |
| `audio_ace_step_1_5_checkpoint.json` | ACE-Step 1.5 | 文生音乐 |

**换 workflow**：上传新 JSON → 在 ⚙ 设置 → 节点映射里配好 node_id → 在 `.env` 或 config.json 的 `workflows.*.file` 里指向新文件。

## 项目结构

```
ai-media-studio/
├── docker-compose.yml
├── .env.example
├── start.sh                       # 一键启动
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── config.json                # 运行时配置（WebUI 生成，gitignore）
│   ├── app/
│   │   ├── main.py                # FastAPI 入口（生成 + 配置 + workflow 管理）
│   │   ├── config.py              # 默认配置（读 .env）
│   │   ├── comfyui_client.py      # ComfyUI 标准 API 客户端
│   │   └── tts_client.py          # IndexTTS2 异步任务式客户端
│   └── workflows/                 # ComfyUI API 格式 workflow JSON
└── frontend/
    └── index.html                 # WebUI（单文件，无构建步骤）
```

## 硬件参考

| 组件 | 参考配置 |
|------|---------|
| GPU | 2× RTX 4090D (24GB×2)，ComfyUI 侧 |
| RAM | 64GB |
| 网络 | 局域网 1Gbps+ |

## 路线规划

- [x] 文生图 / 图生图（双模型）
- [x] 文生视频 / 图生视频（MiniMax H3）
- [x] 文生音乐（ACE-Step 1.5）
- [x] 语音合成（IndexTTS2）
- [x] WebUI 自助配置（地址/node_id/workflow 上传）
- [ ] 批量生成队列
- [ ] 历史记录 + 收藏
- [ ] 多用户支持
- [ ] 结果分享短链接

## License

[MIT](LICENSE)
