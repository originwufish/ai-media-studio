<div align="center">

# AI Media Studio · 本机 AI 工坊

**一个把离线图片 / 视频 / 语音生成串成生产线的本地 WebUI。**
ComfyUI 出图出片，IndexTTS2 出声，中间那层界面、参数、示例、历史记录，这里都补齐。

[为什么做这个](#为什么做这个) · [界面](#界面) · [快速开始](#快速开始) · [API](#api) · [项目结构](#项目结构)

</div>

<p align="center">
  <img src="docs/screenshots/01-image.jpg" width="920" alt="AI Media Studio 图片工作台" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/ComfyUI-Standard%20API-blue?style=flat-square" />
  <img src="https://img.shields.io/badge/Models-Z--Image%20%7C%20Qwen%20Image%202.1%20%7C%20MiniMax%20H3-6f42c1?style=flat-square" />
  <img src="https://img.shields.io/badge/TTS-IndexTTS2-2ea44f?style=flat-square" />
  <img src="https://img.shields.io/badge/Backend-FastAPI-009688?style=flat-square" />
  <img src="https://img.shields.io/badge/Frontend-Vite%20%2B%20Vanilla%20JS-f7c948?style=flat-square" />
  <img src="https://img.shields.io/badge/Docker-Ready-2496ed?style=flat-square" />
  <img src="LICENSE" alt="License" />
</p>

---

## 为什么做这个

手上其实早就有能跑的东西了：一台 GPU 机器上跑着 ComfyUI，Z-Image、Qwen Image 2.1、MiniMax H3、ACE-Step 的 workflow 都调通了；另一头 IndexTTS2 的零样本克隆也稳定。**每个单点都能出结果，但没有一个连起来的前后端界面能真正拿来干活。**

于是每次要出素材，流程是这样的：打开 ComfyUI 那张塞满节点的画布 → 逐个改 prompt、分辨率、种子 → 点排队 → 等 → 去 output 目录翻文件名 → 拖进剪辑软件。想换个音色，再去另一套 TTS 页面贴文本、传参考音频。**中间没有参数记忆、没有历史记录、没有可复用的示例，也没法把「图生视频」这种跨环节的事一次做完。**

这个项目就是那层缺失的胶水：

- 一个界面把 **图片 / 视频 / 语音** 三条产线放在同一套交互里，参数（模型、宽高比、分辨率、时长、音色、情感）都是可点选的，不用记节点名
- 内置 **420 条中文图片示例词 + 9 条视频示例词**，带分类和关键词搜索，点一下直填输入框
- **历史任务列表**记录每次真实产出：图/片/音、模式（文生图 / 编辑图片、文生视频 / 单图生视频 / 首尾帧生视频 / 全能参考）、模型、宽高比、分辨率、时长，以及**当次用的提示词**——随时回填、复制、下载
- 所有生成都走 **ComfyUI 标准 API**（`POST /prompt` + `/ws` 进度 + `/view` 取结果），workflow 是外部文件，换模型改 JSON 就行，不动代码

一句话：**ComfyUI / IndexTTS2 是发动机，这里是仪表盘和变速箱。**

## 功能

| 模块 | 能力 | 引擎 |
|---|---|---|
| 图片 · 文生图 | 双模型切换：`Z-Image-Turbo` 求快，`Qwen Image 2.1` 求稳（可开 LLM 扩写） | ComfyUI |
| 图片 · 编辑 | 参考图（最多 10 张）+ 指令改图，自动按 `auto` 宽高比反推尺寸预算 | ComfyUI |
| 视频 · 四种模式 | 文生视频 / 单图生视频 / 首尾帧生视频 / 全能参考（最多 3 张参考图） | MiniMax H3 |
| 视频 · 参数 | 时长 4–15 秒、宽高比（跟随参考 / 1:1 / 9:16 / 16:9 / 21:9 …）、1K / 1.5K | MiniMax H3 |
| 语音 · 预置音色库 | 51 个音色分三组：普通人物 14 / 主播人物 12 / 特殊人物 25，支持搜索、试听 | IndexTTS2 |
| 语音 · 克隆 | 上传 5–15 秒干净人声即可克隆；语速、音量、情感（基础情感可选项） | IndexTTS2 |
| 语音 · 历史波形 | 播放时波形随音频进度高亮，卡片与弹窗都能直接播 | 前端 Canvas |
| 示例词库 | 图片 420 条（12 个分类）/ 视频 9 条，关键词 + 分类组合过滤，一键填入、复制、下载 | 静态数据 |
| 历史任务 | 每页独立历史（图片 / 视频 / 语音），含模式标签、参数 chips、原始提示词，localStorage 保留 60 条 | 前端 |
| 实时进度 | WebSocket 推送 ComfyUI 采样进度，页面无需刷新 | `ws://…/ws/progress` |
| 设置 | 服务地址热切换、workflow 节点映射、workflow 上传/下载，保存即生效不重启 | 后端 |
| 界面 | 简 / 繁 / 英三语，明暗主题，纯原生 JS 无框架依赖 | 前端 |

## 界面

**图片工作台** — 左边输入，右边任务列表；提示词计数 `0 / 1200`，参数全部点选。

<img src="docs/screenshots/01-image.jpg" width="880" />

**示例词库** — 420 条中文提示词，分类过滤 + 关键词搜索，标题栏显示命中数。

<img src="docs/screenshots/02-gallery.jpg" width="880" />

搜索「海报」：`128 / 420` 命中，多关键词以空格分隔、需同时命中。

<img src="docs/screenshots/03-gallery-search.jpg" width="880" />

**历史任务详情** — 模式、模型、宽高比、分辨率作为参数 chips，下面是当次真实提示词，可一键回填。

<img src="docs/screenshots/04-history-pop.jpg" width="880" />

**视频工作台** — 四种生成模式一眼可见，示例区带真实成片封面。

<img src="docs/screenshots/05-video.jpg" width="880" />

**语音工作台** — 音色库按普通人物 / 主播人物 / 特殊人物分组，可搜索；语速、音量、情感都是可选项。

<img src="docs/screenshots/06-tts.jpg" width="880" />

**设置** — 改地址、对节点、换 workflow，全部在 WebUI 里完成。

<img src="docs/screenshots/07-settings.jpg" width="880" />

## 架构

```
┌──────────────────────────────────────────────────────────────┐
│  Browser  ── Vite 构建的静态包（原生 JS + CSS，无框架）        │
└───────┬──────────────────────────────────────────────────────┘
        │  HTTP /api/*        WebSocket /ws/progress
┌───────▼──────────────────────────────────────────────────────┐
│  FastAPI  (backend/app)                                      │
│   ├─ main.py            路由：图片 / 视频 / 音乐 / 语音        │
│   ├─ config.py          默认配置（读 .env，可被 config.json 覆盖）│
│   ├─ comfyui_client.py  ComfyUI 标准 API：/prompt /history /ws │
│   └─ tts_client.py      IndexTTS2 异步任务式 API              │
│                                                              │
│  示例数据：frontend/prompts.json、video-prompts.json           │
│  产物目录：backend/output（/output 静态暴露）                  │
└───────┬──────────────────────────────┬───────────────────────┘
        │ ComfyUI 标准 API              │ HTTP 任务 API
┌───────▼──────────────┐      ┌────────▼─────────────┐
│  ComfyUI             │      │  IndexTTS2           │
│  Z-Image / Qwen 2.1  │      │  零样本克隆           │
│  MiniMax H3 / ACE    │      │                      │
└──────────────────────┘      └──────────────────────┘
```

**设计约束**：本工作台**不依赖任何自定义接口**。图片、视频、音乐全部通过 ComfyUI 官方 API 提交 workflow JSON；因此只要你能在 ComfyUI 里跑通，这里配好 `node_id` 映射就能用。语音同理，走 IndexTTS2 的任务接口。

## 快速开始

### 前置条件

- Docker + Docker Compose（或本地 Python 3.11 + Node 18+）
- 一台能跑 ComfyUI 的 GPU 机器，且已装好对应模型与自定义节点
- 一个 IndexTTS2（或兼容）TTS 服务

### Docker

```bash
git clone https://github.com/originwufish/ai-media-studio.git
cd ai-media-studio

cp .env.example .env      # 填 COMFYUI_HOST / COMFYUI_PORT / TTS_HOST / TTS_PORT
./start.sh                # 等价于 docker compose up -d --build（镜像内会自动构建前端）
```

打开 `http://localhost:8080`，进 **设置** 确认地址 → 「测试连接」→ 回到图片页开始生成。

### 本地开发（无 Docker）

```bash
# 后端
cd backend
pip install -r requirements.txt
python _run_server.py            # 127.0.0.1:8080

# 前端（另开终端）
cd frontend
npm install
npm run build                    # 生产：构建到 dist/，由 server.py 直接服务
# 或 npm run dev                 # 开发：vite dev server，/api 与 /ws 自动代理到 8080
```

> `/` 路由优先返回 `frontend/dist/index.html`；没构建时回落到源码版 `index.html`（需配合 `npm run dev` 使用）。

### 首次使用

1. **注册**：首次打开会被登录闸门挡住，点「注册」建账号 —— **第一个账号自动是管理员**，之后再注册的都是普通用户
2. **设置** 页填入 ComfyUI / TTS 地址，点「保存地址」（写 `backend/config.json`，立即生效）
3. 点「测试连接」看右上角两个指示灯是否变绿
4. 确认 `backend/workflows/` 里的 workflow 与你的 ComfyUI 环境一致，不一致就「上传替换」
5. node_id 对不上时，在节点映射表里改（格式 `节点id.输入名`）
6. 图片 / 视频 / 语音三个 Tab 开始生成

## 账号与权限

两种角色，**注册后需管理员审批**才能登录（第一个注册的账号例外，直接成为管理员以便把系统用起来）：

| 角色 | 能看到什么 | 能做什么 |
|---|---|---|
| 管理员 `admin` | 图片 / 视频 / 语音 / **设置** / **账号管理** | 生成 + 服务地址、workflow、节点映射、审批新注册、改角色 |
| 普通用户 `user` | 图片 / 视频 / 语音 | 只用生成能力；设置与账号管理两个入口在界面上不出现，后端也返回 403 |

- 账号存在 SQLite：`backend/data/ams.db`（已 gitignore，不入库；删掉即清空所有账号，下次注册的又是管理员）
- 密码用 PBKDF2-HMAC-SHA256（20 万轮 + 随机盐）存哈希；会话是 HttpOnly Cookie，默认 7 天
- 登录态也支持 `Authorization: Bearer <token>`，前端托管在别的域时可改用 token 方式
- 想重新指定管理员：管理员在「账号管理」页点「设为管理员 / 降为普通」；系统至少保留一个管理员
- 账号处置三件套全在这一页：`待审核` 行可「通过 / 拒绝」；`正常` 行可「停用」（变 `rejected`，登录立刻 403，随时可再「通过」恢复）；任意非本人账号可「删除」（连带清会话，不可恢复）。当前登录的自己那行不显示停用/删除按钮，后端也会拦

### 注册审批流程

1. 访客在登录闸门切到「注册」，提交账号密码 → 后端建号但状态为 `pending`，**不建立会话**（注册成功不等于登录成功）
2. 同时生成一次性审批 token，把审批邮件发到管理员邮箱（默认 `2857299831@qq.com`），正文含「通过」「拒绝」两个按钮，链接指向 `GET /api/auth/review?token=…&action=approve|reject`
3. 管理员点邮件按钮 → 浏览器打开审批结果页（通过 / 已拒绝 / 链接失效三种状态），该账号状态随之变 `active` 或 `rejected`；token 立刻作废，不能二次使用
4. 没配 SMTP 时邮件发不出去（`mailSent:false`），两种兜底：管理员在站内「账号管理」页对 `待审核` 行直接点「通过 / 拒绝」；或者看后端日志里打印的审批链接
5. 待审核账号登录返回 `403 账号还在等管理员审批`；被拒账号登录同样 403，已发出的会话也立即失效

| 环境变量 | 默认 | 说明 |
|---|---|---|
| `AMS_DB_PATH` | `backend/data/ams.db` | 账号库路径 |
| `AMS_ALLOW_REGISTER` | `1` | 设 `0` 关闭注册（之后只能登录已有账号） |
| `AMS_SESSION_TTL` | `604800` | 会话有效期（秒） |
| `AMS_COOKIE_SAMESITE` | `lax` | 跨域前端托管时改 `none`（需 https） |
| `AMS_ADMIN_EMAIL` | `2857299831@qq.com` | 审批邮件收件人 |
| `AMS_SMTP_HOST` / `AMS_SMTP_PORT` | `smtp.qq.com` / `465` | 发件服务器（465 走 SSL） |
| `AMS_SMTP_USER` / `AMS_SMTP_PASS` | 空 | 发件账号与**授权码**（不是登录密码）。两个都填上才会实际发信，否则 `mailReady=false` |
| `AMS_BASE_URL` | 空 | 邮件里审批链接的对外前缀，如 `https://ams.example.com`；留空则取当次请求的 host |

QQ 邮箱授权码在「邮箱设置 → 账号 → POP3/IMAP/SMTP 服务」开启后获取，写进 `backend/.env`：

```dotenv
AMS_SMTP_USER=2857299831@qq.com
AMS_SMTP_PASS=你的授权码
```

接口：`POST /api/auth/register`、`POST /api/auth/login`、`POST /api/auth/logout`、`GET /api/auth/me`、`GET /api/auth/users`（管理员，附带 `pending` / `mailReady` / `adminEmail`）、`POST /api/auth/users/{id}/role`（管理员）、`POST /api/auth/users/{id}/approve`（管理员，body `{"approve":true|false}`，`false` 即拒绝/停用）、`DELETE /api/auth/users/{id}`（管理员，删账号并清其会话，不能删自己、不能删最后一个管理员）、`GET /api/auth/review`（免登录，邮件里的审批链接）。未登录访问其他 `/api/*` 返回 401。

## 部署

### 部署架构

本项目是**无状态 Web 层 + 有状态推理层**的经典两段式结构：Web 层只做参数编排、任务推送、结果落盘，重活全在 GPU 机器上的 ComfyUI 与 IndexTTS2。

**拓扑 A：分离部署（推荐）**——Web 跑在办公机 / CPU 服务器，GPU 机器只跑推理。

```
                     局域网 / 内网
   浏览器 ────────────────┐
                          │ HTTP :8080
              ┌───────────▼──────────────────┐
              │  Web 层（本仓库镜像）          │
              │  FastAPI + 静态前端 :8080      │
              │  产物：/app/output（卷）        │
              └───┬──────────────────────┬───┘
                  │ POST /prompt          │ POST /api/v1/tts/tasks
                  │ WS   /ws              │ GET  /api/v1/tts/tasks/{id}
      ┌───────────▼─────────┐   ┌─────────▼──────────────┐
      │ ComfyUI   :8188     │   │ IndexTTS2  :8000~xxxx  │
      │ 文生图 / 图生图      │   │ 零样本克隆（任务式）    │
      │ 视频 / 音乐          │   └─────────┬──────────────┘
      └─────────────────────┘             │ 结果 wav
                              ┌───────────▼──────────────┐
                              │ 对象存储 MinIO/S3 :9000  │
                              │ （返回对象 key 时必配）   │
                              └──────────────────────────┘
```

**拓扑 B：单机全量**——GPU 机器上同时跑 ComfyUI、IndexTTS2 和 Web 层，`http://<GPU机IP>:8080` 直接用。适合单人或小团队，缺点是 Web 与推理抢同一张卡。

| 服务 | 默认端口 | 是否对外 | 部署位置 |
|---|---|---|---|
| Web（本仓库） | 8080 | 是（只给内网） | 任意 x86_64 机器 / 容器 |
| ComfyUI | 8188 | 否 | GPU 机器（建议 ≥24GB 显存） |
| ComfyUI WebSocket | 同 8188 | 否 | 同上 |
| IndexTTS2 | 8000（按你的部署） | 否 | GPU 机器（≥16GB 显存） |
| MinIO / S3 | 9000 | 否 | 仅在 TTS 返回对象 key 时需要 |

**资源参考**：Web 层 2 核 4GB 足够（镜像约 400MB）；ComfyUI 侧跑 Z-Image / Qwen Image 2.1 / MiniMax H3 建议 24GB 显存起步；8 秒 H3 视频单卡约 5–15 分钟。

**拓扑 C：前端上 GitHub Pages，后端公网可达**——前端变成纯静态托管（免费、带 HTTPS），Web 层仍留在内网，靠隧道或端口映射暴露成 HTTPS 域名。适合「给外部的人看页面 + 用自己机器算」的演示场景，注意浏览器在 `https` 页面里只能请求 `https` 后端。

```
  浏览器 ──https──► originwufish.github.io/ai-media-studio   （静态包，无后端）
                          │  fetch / ws 带上 runtime-config 里的 apiBase
                          ▼
                 https://<隧道域名> ──► 内网 Web 层 :8080 ──► ComfyUI / IndexTTS2
```

---

### 发布到 GitHub Pages（前端托管 + 连你自己的后端）

Pages 只托管前端静态文件，**不提供后端**。所以 Pages 版保留完整界面与账号逻辑，后端地址由你在页面上填一次：

1. 打开 `https://<用户名>.github.io/ai-media-studio/`，顶栏右侧会多一个「**连接后端**」按钮（没连后端时才有）
2. 填上自己后端的地址（如 `https://ams.example.com`），保存即重载，之后登录 / 生成 / 账号管理 / 审批全部走这个后端
3. 登录管理员账号后，**设置 → 后端服务地址**里也能改，并有一个「复制分享链接」按钮，生成 `…/?api=https://ams.example.com` 形式的链接——发给任何人，打开就是已连好的站点

地址的优先级：`?api=` 参数 → 浏览器本地保存 → `runtime-config.js` 里的 `apiBase`（构建时写死）。

构建产物与本地 `dist` 分开存放（`dist-pages`），打 Pages 包不会覆盖本地正在用的前端；`runtime-config.js` 在运行时注入后端地址，改地址不需要重新构建。

```powershell
# 纯静态演示：词库 + 示例历史可浏览，生成与账号提示「先连接后端」
.\deploy-pages.ps1 -Token $env:GITHUB_TOKEN

# 后端已暴露到公网时：直接把地址写进包，任何人打开都可用
.\deploy-pages.ps1 -Token $env:GITHUB_TOKEN -ApiBase https://your-domain
```

脚本做三件事：`VITE_BASE=/ai-media-studio/` + `AMS_PAGES=1` 构建到 `frontend/dist-pages` → 按 `-ApiBase` 重写 `runtime-config.js` → 强推 `gh-pages` 分支。

**跨域必须知道的两件事**

- Pages 是 `https`，浏览器**不允许**它请求 `http://` 后端（mixed content）。所以后端要用 https（反代 + 证书、Cloudflare 隧道等），本机 `http://172.16.x.x:8080` 只能被局域网内的 http 页面用。
- 前端托管在别的域时，第三方 Cookie 多数浏览器默认拦，所以跨域模式改用 **Bearer token**（登录接口会同时返回 `token`，前端存 localStorage 并放进 `Authorization` 头），后端 CORS 保持 `CORS_ORIGINS=*` 即可，无需开 `credentials`。

`runtime-config.js` 的字段：

| 字段 | 作用 |
|---|---|
| `apiBase` | 后端根地址；留空则等你在页面上填 |
| `assetBase` | 词库与示例媒体目录，Pages 版指向 `/ai-media-studio/static/` |
| `mediaBase` | 大体积成片所在目录，可单独指回后端 |
| `hideSettings` / `staticDemo` | 是否隐藏「设置」页 / 首页是否按静态演示处理（没接后端时不连 WS、不探活） |

Pages 版实测（`?api=` 指向本机后端）：未连接时顶栏显示「连接后端」→ 点「设置」直接弹出地址框 → 保存后进入登录闸门 → 管理员登录后 5 个 tab 齐全 → 账号管理 3 行 → 跨域 `/api/voices` 200 返回 50 条 → 退出后 token 清空、闸门重新出现，控制台 0 报错。

---

### 方式一：Docker（Linux 推荐，Windows 用 Docker Desktop）

镜像为两阶段构建：`node:20-slim` 里 `vite build` 出静态包，再拷进 `python:3.11-slim`，最终只暴露 8080。

```bash
cp .env.example .env       # 至少填 COMFYUI_HOST/PORT、TTS_HOST/PORT
docker compose up -d --build
docker compose logs -f     # 看到 Uvicorn running on http://0.0.0.0:8080 即成功
```

持久化与挂载：

| 宿主机 | 容器 | 说明 |
|---|---|---|
| `./backend/workflows/` | `/app/backend/workflows:ro` | 换 workflow 只需改文件 + 重启，不用重建镜像 |
| `media_output`（命名卷） | `/app/backend/output` | 生成产物；要直接看到文件可改成 `./backend/output:/app/backend/output` |
| — | `/app/backend/voices` | 音色库打在镜像里；要随时加音色就挂 `./backend/voices:/app/backend/voices` |

> 容器内刻意保持仓库的目录层级（`/app/backend/app`、`/app/frontend/dist`），因为 `config.py` / `server.py` 用 `__file__` 的 `../..` 推导 voices、workflows、frontend 路径；换成扁平布局会找不到前端和音色。

常用运维：

```bash
docker compose ps                        # 状态
docker compose restart web               # 改完 .env 重启
docker compose down                      # 停止（保留产物卷）
docker compose down -v                   # 连产物卷一起删（谨慎）
curl http://127.0.0.1:8080/api/health    # {"comfyui":"ok","tts":"ok"}
```

Windows 上（Docker Desktop 已开 WSL2 后端）命令完全一致，用 PowerShell 执行即可。

---

### 方式二：Linux 裸机（systemd 托管）

```bash
# 1) 系统依赖
sudo apt update
sudo apt install -y git curl python3.11 python3.11-venv
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# 2) 代码与依赖
sudo mkdir -p /opt && sudo chown $USER /opt
git clone https://github.com/originwufish/ai-media-studio.git /opt/ai-media-studio
cd /opt/ai-media-studio

python3.11 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt

# 3) 构建前端（生产环境由后端直接服务 dist/）
cd frontend && npm ci && npm run build && cd ..

# 4) 配置：裸机模式读 backend/.env
cp .env.example backend/.env
vi backend/.env            # 填 GPU 机器地址
```

`/etc/systemd/system/ai-media-studio.service`：

```ini
[Unit]
Description=AI Media Studio
After=network-online.target

[Service]
Type=simple
User=aimedia
WorkingDirectory=/opt/ai-media-studio/backend
Environment=PYTHONUNBUFFERED=1
ExecStart=/opt/ai-media-studio/.venv/bin/uvicorn app.server:server --factory --host 0.0.0.0 --port 8080
Restart=always
RestartSec=3
# 生成是长任务，给足退出时间
TimeoutStopSec=30

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now ai-media-studio
sudo systemctl status ai-media-studio
journalctl -u ai-media-studio -f
```

> `WorkingDirectory` 必须是 `backend/`，否则 `app.server` 模块找不到；`--factory` 不能省，因为 `server.py` 导出的是工厂函数 `server()`。

防火墙（只对内网放 8080）：

```bash
sudo ufw allow from 192.168.0.0/16 to any port 8080 proto tcp
```

---

### 方式三：Windows 裸机

适合把 Web 层跑在办公 Windows 机器上、GPU 仍在服务器。需要 **Python 3.11+** 与 **Node 18+**。

```powershell
git clone https://github.com/originwufish/ai-media-studio.git D:\ai-media-studio
cd D:\ai-media-studio

py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt

# 构建前端
cd frontend
npm ci
npm run build
cd ..

# 配置（裸机读 backend\.env）
Copy-Item .env.example backend\.env
notepad backend\.env
```

启动（前台，便于看日志）：

```powershell
cd D:\ai-media-studio\backend
..\.venv\Scripts\python.exe -m uvicorn app.server:server --factory --host 0.0.0.0 --port 8080
```

放行端口：

```powershell
New-NetFirewallRule -DisplayName "AI Media Studio 8080" -Direction Inbound `
  -Protocol TCP -LocalPort 8080 -Action Allow -Profile Private
```

**开机自启（两种任选）**

1. 任务计划程序：创建任务 → 触发器「计算机启动时」→ 操作「启动程序」→ 程序填
   `D:\ai-media-studio\.venv\Scripts\python.exe`，参数填
   `-m uvicorn app.server:server --factory --host 0.0.0.0 --port 8080`，起始于 `D:\ai-media-studio\backend`
2. NSSM 注册为服务：`nssm install AiMediaStudio D:\ai-media-studio\.venv\Scripts\python.exe`，参数同上，工作目录 `D:\ai-media-studio\backend`

> 仓库里的 `backend/_run_server.py` 是开发期便利脚本（写死了本机路径与 8080 端口、日志重定向到 `uvicorn.log`），部署时请用上面的通用命令。

---

### 反向代理（可选，团队共用时建议）

生成是长任务（视频可达 15 分钟），反代必须放开读超时并透传 WebSocket：

```nginx
server {
    listen 80;
    server_name ai-media.internal;
    client_max_body_size 200m;          # 多参考图上传

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_read_timeout 3600s;       # 视频生成要等
        proxy_send_timeout 3600s;
    }
}
```

需要鉴权时在 `location /` 里加 `auth_basic` 或在前面套一层带 SSO 的网关——**本程序自身没有账号体系**，直接暴露公网等于把 GPU 借给所有人。

---

### GPU 侧需要准备什么

**ComfyUI**

```bash
# 必须监听 0.0.0.0，否则 Web 层连不上
python main.py --listen 0.0.0.0 --port 8188
```

- 模型：Z-Image-Turbo、Qwen Image 2.1（t2i / i2i）、MiniMax H3、ACE-Step 1.5
- 自定义节点：与 `backend/workflows/*.json` 对齐（JSON 里引用的节点类必须已安装）
- 每个 workflow 用 **Export (API)** 导出，节点编号写进设置页的映射表（`节点id.输入名`）

**IndexTTS2**（任务式接口，实测契约）

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/v1/tts/tasks` | multipart：`text`、`prompt_audio`（必填，5–15 秒干净人声）、`speed`、`volume`，可选 `emo_text` / `emo_ref_audio` / `emo_weight` |
| GET | `/api/v1/tts/tasks/{task_id}` | 返回 `status` 与 `result_path` |
| GET | `/api/v1/tts/tasks/{task_id}/result` | 返回 `audio_path`（备用） |

`result_path` 若只是对象 key（如 `/k3s/indextts/xxx.wav`），必须在设置里配 `TTS_RESULT_BASE` 指向对象存储前缀，否则会明确报错「TTS 返回的是对象 key 而不是完整 URL」。

---

### 部署验收清单

1. `curl http://<web-host>:8080/api/health` → `{"comfyui":"ok","tts":"ok"}`
2. 打开 `http://<web-host>:8080`，右上角 ComfyUI / IndexTTS 两个指示灯为绿
3. 设置页改一次地址并保存 → 刷新后仍是新值（说明 `/app` 或 `backend/config.json` 可写）
4. 图片页生成一张 1K 图，产物出现在任务列表，浏览器可直接打开 `/output/xxx.png`
5. 视频页跑一条 4–8 秒短片，WebSocket 进度条走完并出片
6. 语音页选一个音色合成一段话，能在线播放与下载

### 实测部署记录

两种方式都真机跑过（不是纸面方案）：

| 环境 | 方式 | 结果 |
|---|---|---|
| Windows 11 + Python 3.14 + uvicorn | 裸机（`python -m uvicorn app.server:server --factory`） | ✅ 首页、`/api/health` 均 200 |
| Ubuntu 24.04 + Docker 20.10.12 + Compose v2.26 | `docker compose up -d --build` | ✅ 镜像 375MB，容器起后 15 秒健康 |

在 Linux 容器实例上逐项验过：

- `/` 返回带 hash 的构建页面，`/assets/*.js` `.css` 均 200
- `/api/health` → `{"comfyui":"ok","tts":"ok"}`（跨机器访问 GPU 机 8188 / TTS 端口）
- `/api/voices` → 50 个音色、三组分组完整
- 文生图真跑一条：`z-image / 1:1 / 1K`，1 分 30 秒出图，产物落 `/app/backend/output`，`/output/xxx.png` 可直接访问
- 历史任务卡的模式标签、参数 chips、示例词库 420 条、分类过滤均正常

未在本次测试覆盖：视频（单条 5–15 分钟，测试环境未跑完）、语音（上游 IndexTTS2 服务端当时报了 `CUDA error: device-side assert triggered`，与本项目无关，接口契约与错误透传已验证）。

### 常见问题

| 现象 | 原因与处理 |
|---|---|
| 页面 404 / 白屏 | 裸机部署时忘了 `npm run build`（后端只服务 `frontend/dist`）；或用 `npm run dev` 起了 vite |
| `/api/health` 里 comfyui 为 error | ComfyUI 没加 `--listen 0.0.0.0`，或容器端口没映射，或防火墙挡住 8188 |
| 提交后报 `Invalid prompt` / `KeyError` | workflow 的 `node_id` 与映射表不一致，去设置页按当前 workflow 改 |
| 视频一直卡在进度条 | 正常，8 秒 H3 单卡 5–15 分钟；确认 nginx `proxy_read_timeout` 够长 |
| 语音报「TTS 返回的是对象 key」 | 配 `TTS_RESULT_BASE`；或让 TTS 直接返回完整音频 URL |
| 图片/视频能生成但语音 500 | 音色参考音频缺失：`backend/voices/spk/<key>.wav` 不存在，或不是 5–15 秒干净人声 |
| Windows 下路径报错 | 项目含中文目录（如示例素材），部署路径请用纯英文；Python 3.11 venv 不要放在带空格目录 |
| 容器里改了 workflow 不生效 | workflows 是只读挂载 + 启动时读取，改完 `docker compose restart web` |

---

## 配置

`.env`（或被 WebUI 覆盖后的 `backend/config.json`）：

| 变量 | 说明 | 默认 |
|---|---|---|
| `COMFYUI_HOST` / `COMFYUI_PORT` | ComfyUI 地址 | `127.0.0.1:8188` |
| `COMFYUI_WS_PORT` | ComfyUI WebSocket 端口，一般同主端口 | 同 `COMFYUI_PORT` |
| `TTS_HOST` / `TTS_PORT` | IndexTTS2 地址 | `127.0.0.1:8080` |
| `TTS_RESULT_BASE` | TTS 若先落对象存储，填结果下载前缀；直接返回音频流则留空 | 空 |
| `VOICES_DIR` | 预置音色库目录（`voices.json` + `spk/*.wav`） | `backend/voices` |
| `WORKFLOW_ZIMAGE` / `WORKFLOW_QWEN_T2I` / `WORKFLOW_QWEN_I2I` / `WORKFLOW_MINIMAX` / `WORKFLOW_ACE` | 各产线使用的 workflow 文件 | 见 `backend/workflows/` |

`backend/workflows/` 预置 6 个 ComfyUI API 格式 workflow：

| 文件 | 用途 | 来源 |
|---|---|---|
| `image_z_image_turbo_api.json` | 文生图（快） | 开源项目基础上修改 |
| `qwen_image_2.1_t2i_api.json` | 文生图（强约束，支持 LLM 扩写） | 开源项目基础上修改 |
| `qwen_image_2.1_i2i_api.json` | 图片编辑（多参考图） | 开源项目基础上修改 |
| `Minimax_all_enhance.json` | 视频四模式（文生 / 单图 / 首尾帧 / 全能参考） | **B站UP主 yz_金鱼 原创** |
| `Minimax_all.json` | 视频（基础版） | 开源项目基础上修改 |
| `audio_ace_step_1_5_checkpoint.json` | 文生音乐 | 开源项目基础上修改 |

> 署名说明：`Minimax_all_enhance.json` 为 B站UP主 yz_金鱼 原创；其余 TTS 相关文件与另外几个 JSON workflow 均在本项目所基于的开源项目上修改而来。设置页「Workflow 文件」列表里同样标注了这条署名。

Workflow 导出方式：ComfyUI 画布右上角菜单 → **Export (API)** → 保存 JSON。

## API

完整交互文档：`http://localhost:8080/docs`（FastAPI Swagger）。

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/image/text2img` | 文生图，`model=z-image\|qwen2.1`，`aspect_ratio`、`resolution`、`batch`、`refine` |
| POST | `/api/image/img2img` | 图片编辑，`file` + `file_1`/`file_2`… 多参考图 |
| POST | `/api/video/generate` | 视频，`mode=text2vid\|img2vid\|firstlast\|reference`，`duration` 4–15 |
| POST | `/api/music/text2music` | 文生音乐 |
| POST | `/api/tts` | 语音合成，`text` + 音色或 `prompt_audio` |
| GET | `/api/voices` / `/api/voices/groups` | 音色清单 / 分组 |
| GET·POST | `/api/config` | 读取 / 写入运行时配置 |
| GET | `/api/workflows` · POST `/api/workflows/upload` | workflow 列表 / 上传 |
| WS | `/ws/progress` | 生成进度与结果推送 |

```bash
# 文生图
curl -X POST http://localhost:8080/api/image/text2img \
  -F "prompt=深红影棚里的美妆大片，硬光，反光板补光" \
  -F "model=z-image" -F "aspect_ratio=2:3" -F "resolution=1K"

# 图片编辑（多参考图）
curl -X POST http://localhost:8080/api/image/img2img \
  -F "file=@ref.png" -F "prompt=保留人物，把背景换成雨夜霓虹街道"

# 首尾帧生视频
curl -X POST http://localhost:8080/api/video/generate \
  -F "mode=firstlast" -F "prompt=镜头推进，发丝被风吹动" \
  -F "duration=8" -F "aspect_ratio=16:9" -F "resolution=1K" \
  -F "file_0=@first.png" -F "file_1=@last.png"

# 语音合成
curl -X POST http://localhost:8080/api/tts \
  -F "text=这是一段用来测试音色的示例文本。" -F "voice=bxf"
```

生成结果通过 WebSocket 推给前端（含 `kind`、`url`、`mode`、`prompt`、`aspect_ratio`、`resolution` 等字段），历史记录据此落档。

## 项目结构

```
ai-media-studio/
├── backend/
│   ├── app/
│   │   ├── main.py            # FastAPI 全部路由（约 1000 行）
│   │   ├── server.py          # 本地入口：优先服务 dist 构建产物
│   │   ├── config.py          # .env 默认值 + config.json 运行时覆盖
│   │   ├── comfyui_client.py  # ComfyUI 标准 API 客户端（提交/轮询/WS/取图）
│   │   └── tts_client.py      # IndexTTS2 任务式客户端
│   ├── workflows/             # 6 个 ComfyUI API 格式 workflow
│   ├── voices/                # voices.json 分组表 + spk/*.wav 参考音频
│   └── output/                # 生成产物（gitignore）
├── frontend/
│   ├── index.html             # 单页骨架（所有视图 + 示例网格）
│   ├── src/
│   │   ├── app.js             # 全部交互逻辑（约 2000 行，无框架）
│   │   ├── style.css          # 设计令牌 + 三栏布局 + 明暗主题
│   │   ├── i18n.js            # 简 / 繁 / 英
│   │   └── main.js            # Vite 入口
│   ├── prompts.json           # 420 条中文图片提示词（12 分类）
│   ├── video-prompts.json     # 9 条视频提示词（含封面与成片）
│   ├── images/ · video-examples/ · audio-examples/   # 示例媒体
│   └── demo-history.json      # 历史记录里预置的真实产出
├── docs/screenshots/          # README 截图
├── docker-compose.yml
├── .env.example
└── start.sh
```

## 一些实现取舍

**为什么不用现成的工作流平台？** ComfyUI 的节点图适合调参，不适合交付。目标是让不会打开节点图的人也能出素材，所以这里只暴露「模型、宽高比、分辨率、时长、音色、情感」这六类参数，其余全部钉在 workflow 里。

**为什么 workflow 用 node_id 映射而不是写死？** 同一套代码要对接多台机器、多个模型版本，节点编号一改就全废。`node_id.input_name` 映射表存在 config 里，换环境只改表格。

**示例词库为什么是静态 JSON？** 420 条提示词是打磨过的人工产物，放进后端数据库反而增加部署成本；静态 JSON 跟着前端走，`fetch` 一次即可，还能被 `vite build` 直接打包。

**历史记录为什么不落数据库？** 单人本地工坊，数据量小（60 条上限），localStorage 足够；关键是**把后端推送的 `mode` / `prompt` / 参数原样存下来**，这样从接口直调生成的结果也能在历史里看到完整参数，而不是只显示一个文件名。

**语音为什么限制 1200 字？** 长文本在 IndexTTS2 上要切句拼接，拼接处的韵律问题比省事更麻烦；1200 字大约 3–5 分钟音频，够覆盖绝大多数口播场景。前端计数实时显示，超了直接拦住。

## 已知限制

- **单用户**：没有账号体系与权限，默认只监听本机；要多人用请加一层反代与鉴权
- **视频时长**：受 MiniMax H3 workflow 约束，实用区间 4–15 秒，8 秒片段单卡约 5–15 分钟
- **音色参考音频**：`backend/voices/spk/*.wav` 是本地采集的参考音频，**未随仓库分发**，请自行放入同名文件（`voices.json` 里的 key 即文件名）
- **示例媒体**：`frontend/video-examples/` 与 `images/` 只放了 README 用得到的少量样例，完整素材请自备
- 前端无框架、无 TypeScript，代码量上来后维护性依赖纪律

## 路线图

- [x] 文生图 / 图片编辑（双模型，多参考图）
- [x] 视频四模式（文生 / 单图 / 首尾帧 / 全能参考）
- [x] 语音合成 + 音色分组 + 克隆 + 情感
- [x] WebUI 自助配置（地址 / node_id / workflow 上传）
- [x] 示例词库 + 关键词搜索
- [x] 历史任务（模式标签 / 参数 chips / 提示词回填 / 波形播放）
- [ ] 批量队列与串行排队
- [ ] 历史记录导出 / 服务端存储
- [ ] 多用户与配额

## 致谢

- [ComfyUI](https://github.com/comfyanonymous/ComfyUI) —— 图片 / 视频 / 音乐生成引擎
- [IndexTTS2](https://github.com/index-tts/index-tts) —— 语音合成
- 示例提示词参考 [awesome-gpt-image-2](https://github.com/freestylefly/awesome-gpt-image-2)，已全部中文化并做过改写

## License

[MIT](LICENSE)
