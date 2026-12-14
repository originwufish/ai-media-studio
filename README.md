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

# 1) 先构建前端（容器只拷贝源码，dist 需要本地生成）
cd frontend && npm install && npm run build && cd ..

# 2) 配置服务地址并启动
cp .env.example .env      # 填 COMFYUI_HOST / COMFYUI_PORT / TTS_HOST / TTS_PORT
./start.sh                # 等价于 docker compose up -d --build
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

1. **设置** 页填入 ComfyUI / TTS 地址，点「保存地址」（写 `backend/config.json`，立即生效）
2. 点「测试连接」看右上角两个指示灯是否变绿
3. 确认 `backend/workflows/` 里的 workflow 与你的 ComfyUI 环境一致，不一致就「上传替换」
4. node_id 对不上时，在节点映射表里改（格式 `节点id.输入名`）
5. 图片 / 视频 / 语音三个 Tab 开始生成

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

| 文件 | 用途 |
|---|---|
| `image_z_image_turbo_api.json` | 文生图（快） |
| `qwen_image_2.1_t2i_api.json` | 文生图（强约束，支持 LLM 扩写） |
| `qwen_image_2.1_i2i_api.json` | 图片编辑（多参考图） |
| `Minimax_all_enhance.json` | 视频四模式（文生 / 单图 / 首尾帧 / 全能参考） |
| `Minimax_all.json` | 视频（基础版） |
| `audio_ace_step_1_5_checkpoint.json` | 文生音乐 |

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
