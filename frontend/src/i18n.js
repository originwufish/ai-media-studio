/* i18n.js — 运行时三语切换（简体中文 / 繁體中文 / English）
 *
 * 设计要点（这是上一版失败的原因，别再退回旧做法）：
 * 1. 源文本永远是简体中文。每个文本节点第一次被翻译时，把当时的 zh 原文存进 WeakMap；
 *    之后无论怎么切语言，都从「源文本」重新翻译，而不是在当前文本上叠加。
 *    ——旧版直接在已翻译的文本上查表，en 切回 zh 时就再也查不到 key，等于单向开关。
 * 2. 程序动态写入的中文（进度、失败提示等）走 setI18nText(el, zh)：把源文本写进
 *    data-i18n-src 属性，切换语言时由属性重新渲染。
 * 3. MutationObserver 监听新增节点：弹窗、示例卡、历史卡等后插入的内容也会被翻译。
 * 4. 用户内容（提示词正文、示例标题、音色名）用 data-no-i18n 排除，不做翻译。
 */

const LANGS = ["zh-CN", "zh-TW", "en"];
const SHORT = { "zh-CN": "简", "zh-TW": "繁", "en": "EN" };
const STORE_KEY = "i18n-lang";
const PAGE_TITLE_SRC = "本机 AI 工坊 — 本地音视频生成工作台";

/* 源文本(简中) → [English, 繁體中文] */
const DICT = {
  /* ── 品牌 / 顶栏 ── */
  "本机 AI 工坊": ["AI Media Studio", "本機 AI 工坊"],
  "本机 AI 工坊 — 本地音视频生成工作台": ["AI Media Studio — local audio/video studio", "本機 AI 工坊 — 本地音影片生成工作台"],
  "局域网": ["LAN", "區域網路"],
  "图片": ["Image", "圖片"],
  "视频": ["Video", "影片"],
  "语音": ["Voice", "語音"],
  "设置": ["Settings", "設定"],
  "账号管理": ["Accounts", "帳號管理"],
  "退出": ["Sign out", "登出"],
  "切换外观": ["Toggle appearance", "切換外觀"],
  "切换语言": ["Change language", "切換語言"],
  "语言": ["Language", "語言"],
  "功能切换": ["Switch section", "功能切換"],

  /* ── 通用 ── */
  "关闭": ["Close", "關閉"],
  "删除": ["Delete", "刪除"],
  "下载": ["Download", "下載"],
  "B站UP主 yz_金鱼 原创": ["Original by Bilibili creator yz_金鱼", "B站UP主 yz_金魚 原創"],
  "载入": ["Load", "載入"],
  "填入输入框": ["Fill prompt", "填入輸入框"],
  "复制原文": ["Copy prompt", "複製原文"],
  "来源": ["Source", "來源"],
  "原始提示词": ["Original prompt", "原始提示詞"],
  "预览": ["Preview", "預覽"],
  "载入输入框": ["Load into input", "載入輸入框"],
  "结果": ["Result", "結果"],
  "生成结果": ["Generated result", "生成結果"],
  "关闭本次任务": ["Dismiss task", "關閉本次任務"],
  "删除这条记录": ["Delete this record", "刪除這筆記錄"],
  "提示词载入输入框": ["Load prompt into input", "提示詞載入輸入框"],
  "下载文件": ["Download file", "下載檔案"],
  "查看 / 填入提示词": ["View / use prompt", "檢視 / 填入提示詞"],
  "无预览": ["No preview", "無預覽"],
  "加载更多": ["Load more", "載入更多"],
  "全部": ["All", "全部"],
  "失败": ["Failed", "失敗"],
  "完成": ["Done", "完成"],
  "生成失败": ["Generation failed", "生成失敗"],
  "生成": ["Generate", "生成"],
  "合成": ["Synthesize", "合成"],
  "张数": ["Batch", "張數"],
  "时长": ["DUR", "時長"],
  "秒": ["s", "秒"],
  "语速": ["Speed", "語速"],
  "音量": ["Volume", "音量"],
  "宽高比": ["Aspect", "長寬比"],
  "分辨率": ["Resolution", "解析度"],
  "自动": ["Auto", "自動"],
  "自动比例": ["Auto aspect", "自動比例"],
  "跟随原图": ["Match source", "跟隨原圖"],
  "情感": ["Emotion", "情感"],
  "可选": ["optional", "選填"],
  "本次任务": ["Current task", "本次任務"],
  "历史": ["History", "歷史"],
  "任务列表": ["Tasks", "任務清單"],
  "排队中…": ["Queued…", "排隊中…"],
  "视频排队中，可离开页面": ["Video queued — you can leave this page", "影片排隊中，可離開頁面"],
  "通常 5~15 秒": ["usually 5–15 s", "通常 5~15 秒"],
  "请查看后端日志": ["see backend logs", "請查看後端日誌"],
  "生成结果（无标题）": ["Generated result", "生成結果"],

  /* ── 图片页 ── */
  "局域网直连 · 数据不出内网": ["Direct LAN · data stays on your network", "區域網路直連 · 資料不出內網"],
  "描述画面，图片在局域网里生成。": ["Describe a scene — images render on your LAN.", "描述畫面，圖片在區域網路裡生成。"],
  "Z-Image 快，Qwen 2.1 稳。参考图拖进来就是编辑。": ["Z-Image is fast, Qwen 2.1 is steady. Drop a reference image in to edit.", "Z-Image 快，Qwen 2.1 穩。參考圖拖進來就是編輯。"],
  "文生图": ["Text to Image", "文生圖"],
  "编辑图片": ["Edit Image", "編輯圖片"],
  "描述你想要的画面，我们帮你生成。": ["Describe the image you want — we generate it.", "描述你想要的畫面，我們幫你生成。"],
  "模型": ["Model", "模型"],
  "Z-Image-Turbo · 快速": ["Z-Image-Turbo · Fast", "Z-Image-Turbo · 快速"],
  "Qwen Image 2.1 · 扩写": ["Qwen Image 2.1 · Refine", "Qwen Image 2.1 · 擴寫"],
  "描述你想如何编辑这些图片…": ["Describe how you want to edit these images…", "描述你想如何編輯這些圖片…"],
  "（主图必传，参考图可选，最多 3 张）": ["(main image required; up to 3 optional references)", "（主圖必傳，參考圖選填，最多 3 張）"],
  "主图": ["Main image", "主圖"],
  "参考 1": ["REF 1", "參考 1"],
  "参考 2": ["REF 2", "參考 2"],
  "参考 3": ["REF 3", "參考 3"],
  "REF 1 · 可选": ["REF 1 · optional", "REF 1 · 選填"],
  "REF 2 · 可选": ["REF 2 · optional", "REF 2 · 選填"],
  "示例提示词": ["Example prompts", "範例提示詞"],
  "来自": ["From", "來自"],
  "展开 / 收起": ["Expand / Collapse", "展開 / 收起"],
  "点图片可放大，新任务排在最上面": ["Click an image to enlarge; new tasks appear on top", "點圖片可放大，新任務排在最上面"],
  "点视频缩略图可预览，新任务排在最上面": ["Click a thumbnail to preview; new tasks appear on top", "點影片縮圖可預覽，新任務排在最上面"],
  "点空白处可预览，左侧按钮试听": ["Click the blank area to preview; use the button to listen", "點空白處可預覽，左側按鈕試聽"],
  "暂无历史": ["No history yet", "尚無歷史"],
  "生成完成后会出现在这里。": ["Results appear here when finished.", "生成完成後會出現在這裡。"],
  "合成完成后会出现在这里。": ["Results appear here when finished.", "合成完成後會出現在這裡。"],

  /* ── 图片示例分类 ── */
  "UI 与界面": ["UI & Interfaces", "UI 與介面"],
  "海报与排版": ["Posters & Typography", "海報與排版"],
  "摄影与写实": ["Photography & Realism", "攝影與寫實"],
  "图表与信息可视化": ["Charts & Infographics", "圖表與資訊視覺化"],
  "插画与艺术": ["Illustration & Art", "插畫與藝術"],
  "商品与电商": ["E-commerce & Product", "商品與電商"],
  "其他应用场景": ["Other Use Cases", "其他應用場景"],
  "品牌与标志": ["Brand & Logos", "品牌與標誌"],
  "人物与角色": ["Characters & People", "人物與角色"],
  "历史与古风题材": ["History & Classical Themes", "歷史與古風題材"],
  "场景与叙事": ["Scenes & Storytelling", "場景與敘事"],
  "建筑与空间": ["Architecture & Spaces", "建築與空間"],
  "文档与出版物": ["Documents & Publishing", "文件與出版物"],

  /* ── 视频页 ── */
  "文生 / 图生视频 · 4–30 秒": ["Text / Image to Video · 4–30 s", "文生 / 圖生影片 · 4–30 秒"],
  "一句提示词，短视频在本机出片。": ["One prompt — short clips rendered on this machine.", "一句提示詞，短影片在本機出片。"],
  "文生视频、单图驱动、首尾帧插值、全能参考四种模式。8 秒片段约 5–15 分钟。": ["Text-to-video, single image, first/last frame and full reference. An 8 s clip takes roughly 5–15 min.", "文生影片、單圖驅動、首尾幀內插、全能參考四種模式。8 秒片段約 5–15 分鐘。"],
  "图片模式": ["Image mode", "圖片模式"],
  "视频模式": ["Video mode", "影片模式"],
  "文生视频": ["Text to Video", "文生影片"],
  "单图生视频": ["Image to Video", "單圖生影片"],
  "首尾帧生视频": ["First & Last Frame", "首尾幀生影片"],
  "全能参考": ["Full Reference", "全能參考"],
  "描述镜头内容、运镜、光线、声音设计…": ["Describe the shot: content, camera movement, lighting, sound…", "描述鏡頭內容、運鏡、光線、聲音設計…"],
  "首帧": ["First frame", "首幀"],
  "尾帧": ["Last frame", "尾幀"],
  "来自 提示词 文件夹的实战案例，含参考图与成片": ["Real cases from the prompts folder, with reference images and final clips", "來自 提示詞 資料夾的實戰案例，含參考圖與成片"],

  /* ── 语音页 ── */
  "预置音色 · 零样本克隆": ["Preset voices · zero-shot cloning", "預設音色 · 零樣本克隆"],
  "挑一个声音，或者给它一段你的。": ["Pick a voice — or lend it a slice of yours.", "挑一個聲音，或者給它一段你的。"],
  "预置音色库直接选人开念；也可以用「语音克隆」上传三到七秒的干净人声，模型就会照着这个音色念。": ["Pick a voice from the preset library, or upload 3–7 s of clean speech in Voice Clone mode and the model will read in that voice.", "預設音色庫直接選人開念；也可以用「語音克隆」上傳三到七秒的乾淨人聲，模型就會照著這個音色念。"],
  "输入要合成的文字，用你选/传的音色来念…": ["Type the text to synthesize; your chosen or uploaded voice reads it…", "輸入要合成的文字，用你選/傳的音色來念…"],
  "音色来源": ["Voice source", "音色來源"],
  "预置音色": ["Preset voice", "預設音色"],
  "语音合成": ["Text to Speech", "語音合成"],
  "语音克隆": ["Voice clone", "語音克隆"],
  "选择音色": ["Choose voice", "選擇音色"],
  "从预置音色库里选一个": ["Pick from the preset library", "從預設音色庫裡選一個"],
  "参考音频": ["Reference audio", "參考音訊"],
  "参考音色音频（三到七秒干净人声）": ["Reference audio (3–7 s of clean speech)", "參考音色音訊（三到七秒乾淨人聲）"],
  "搜索音色名 / 英文键，如 小宝、小曹、bxf": ["Search voice name or key, e.g. bxf", "搜尋音色名 / 英文鍵，如 小宝、小曹、bxf"],
  "加载音色库…": ["Loading voices…", "載入音色庫…"],
  "音频示例": ["Audio examples", "音訊範例"],
  "预置音色 / 语音克隆 各两条，点「载入」可直接复现": ["Two presets and two clones — hit Load to reproduce", "預設音色 / 語音克隆 各兩條，點「載入」可直接重現"],
  "下载示例参考音频": ["Download sample reference audio", "下載範例參考音訊"],
  "预置": ["Preset", "預設"],
  "克隆": ["Clone", "克隆"],
  "试听": ["Preview", "試聽"],
  "没有匹配的音色": ["No matching voices", "沒有符合的音色"],

  /* ── 设置页 ── */
  "运行时配置 · 保存即生效": ["Runtime config · applies on save", "執行中設定 · 儲存即生效"],
  "对接你自己的 ComfyUI 和 TTS。": ["Point it at your own ComfyUI and TTS.", "對接你自己的 ComfyUI 和 TTS。"],
  "服务地址保存后立即生效。节点映射决定参数注入到 workflow 的哪个节点。": ["Addresses apply right after saving. Node maps set which workflow node each parameter feeds.", "服務位址儲存後立即生效。節點對應決定參數注入到 workflow 的哪個節點。"],
  "服务地址": ["Service addresses", "服務位址"],
  "ComfyUI 主机": ["ComfyUI host", "ComfyUI 主機"],
  "ComfyUI 端口": ["ComfyUI port", "ComfyUI 端口"],
  "TTS 主机": ["TTS host", "TTS 主機"],
  "TTS 端口": ["TTS port", "TTS 端口"],
  "保存地址": ["Save addresses", "儲存位址"],
  "测试连接": ["Test connection", "測試連線"],
  "Workflow 文件": ["Workflow files", "Workflow 檔案"],
  "文件": ["File", "檔案"],
  "大小": ["Size", "大小"],
  "操作": ["Action", "操作"],
  "后端未连接，列表为空（服务启动后自动填充）": ["Backend not connected — the list fills in once the service is up", "後端未連線，清單為空（服務啟動後自動填入）"],
  "上传替换": ["Upload to replace", "上傳取代"],
  "当前 6 个预置文件已随项目打包，开箱即用。换自己的 workflow 时用上传替换。": ["Six preset files ship with the project, ready to use. Upload to replace them with your own.", "目前 6 個預設檔已隨專案打包，開箱即用。換自己的 workflow 時用上傳取代。"],
  "节点映射": ["Node maps", "節點對應"],
  "保存节点映射": ["Save node maps", "儲存節點對應"],
  "参数": ["Parameter", "參數"],
  "节点位置": ["Node", "節點位置"],
  "暂无节点映射（后端配置里未设置）": ["No node maps yet (nothing configured in the backend)", "暫無節點對應（後端設定裡未設定）"],
  "API 文档（Swagger）": ["API docs (Swagger)", "API 文件（Swagger）"],
  "ComfyUI 原项目": ["ComfyUI project", "ComfyUI 原專案"],
  "IndexTTS 原项目": ["IndexTTS project", "IndexTTS 原專案"],
  "本机 AI 工坊 v0.2.0 · MIT": ["AI Media Studio v0.2.0 · MIT", "本機 AI 工坊 v0.2.0 · MIT"],
  "BACKEND/WORKFLOWS · 预置 6 个，可上传替换": ["BACKEND/WORKFLOWS · 6 presets, replaceable by upload", "BACKEND/WORKFLOWS · 預設 6 個，可上傳取代"],

  /* ── 提示 / 报错 ── */
  "未找到该示例": ["Example not found", "找不到該範例"],
  "已载入示例提示词，按发送即可生成": ["Prompt loaded — hit send to generate", "已載入範例提示詞，按送出即可生成"],
  "已载入示例，参考图已填充，按发送即可生成": ["Example loaded with reference images — hit send to generate", "已載入範例，參考圖已填入，按送出即可生成"],
  "已载入输入框，按发送即可复现": ["Loaded — hit send to reproduce", "已載入輸入框，按送出即可重現"],
  "已载入输入框": ["Loaded into input", "已載入輸入框"],
  "已载入文字，参考音频请重新选择": ["Text loaded — pick the reference audio again", "已載入文字，參考音訊請重新選擇"],
  "已载入文字，音色请重新选择或上传": ["Text loaded — pick or upload a voice", "已載入文字，音色請重新選擇或上傳"],
  "已载入文字和音色，按发送即可复现": ["Text and voice loaded — hit send to reproduce", "已載入文字和音色，按送出即可重現"],
  "音色库未加载完成，请重新选择音色": ["Voice library is still loading — pick again", "音色庫尚未載入完成，請重新選擇音色"],
  "这条没有记录提示词": ["No prompt recorded for this result", "這筆沒有記錄提示詞"],
  "已复制原文": ["Prompt copied", "已複製原文"],
  "复制失败": ["Copy failed", "複製失敗"],
  "请输入提示词": ["Enter a prompt first", "請輸入提示詞"],
  "请先上传主图": ["Upload the main image first", "請先上傳主圖"],
  "请输入修改方向": ["Describe the edit you want", "請輸入修改方向"],
  "请输入要合成的文字": ["Enter the text to synthesize", "請輸入要合成的文字"],
  "请先上传一段三到七秒的干净人声": ["Upload 3–7 s of clean reference speech first", "請先上傳一段三到七秒的乾淨人聲"],
  "请先从音色库里选一个音色": ["Pick a voice from the library first", "請先從音色庫裡選一個音色"],
  "地址已保存，立即生效": ["Addresses saved — applied now", "位址已儲存，立即生效"],
  "测试连接中…": ["Testing connection…", "測試連線中…"],
  "后端未连接": ["Backend not connected", "後端未連線"],
  "音色库加载失败：": ["Failed to load voices: ", "音色庫載入失敗："],
  "加载失败：": ["Failed to load: ", "載入失敗："],
  "示例加载失败": ["Failed to load examples", "範例載入失敗"],
  "提交失败：": ["Submit failed: ", "提交失敗："],
  "（网络错误，请刷新页面重试）": [" (network error — refresh and try again)", "（網路錯誤，請重新整理頁面後再試）"],
  "（这条没有记录提示词）": ["(no prompt recorded)", "（這筆沒有記錄提示詞）"],
  "Qwen 2.1 编辑": ["Qwen 2.1 Edit", "Qwen 2.1 編輯"],
};

/* 正则规则：动态拼出来的中文（含数字/名字），$1 保留原值 */
const RULES = [
  [/^张数 (\d+)$/, "Batch $1", "張數 $1"],
  [/^已等待 ([\d.]+)s · 通常 5~15 秒$/, "Waiting $1 s · usually 5–15 s", "已等待 $1s · 通常 5~15 秒"],
  [/^采样 (\d+)\/(\d+)$/, "Sampling $1/$2", "取樣 $1/$2"],
  [/^文生图 · (.+)$/, "Text to Image · $1", "文生圖 · $1"],
  [/^编辑图片 · 多参考$/, "Edit Image · multi-reference", "編輯圖片 · 多參考"],
  [/^语音 · (.+)$/, "Voice · $1", "語音 · $1"],
  [/^H3 · 文生视频$/, "H3 · Text to Video", "H3 · 文生影片"],
  [/^H3 · 单图生视频$/, "H3 · Image to Video", "H3 · 單圖生影片"],
  [/^H3 · 首尾帧生视频$/, "H3 · First & Last Frame", "H3 · 首尾幀生影片"],
  [/^H3 · 全能参考$/, "H3 · Full Reference", "H3 · 全能參考"],
  [/^已载入文字和音色「(.+)」，按发送即可复现$/, "Text and voice “$1” loaded — hit send to reproduce", "已載入文字和音色「$1」，按送出即可重現"],
  [/^已上传 (.+)$/, "Uploaded $1", "已上傳 $1"],
  [/^节点映射已保存（(\d+) 个 workflow）$/, "Node maps saved ($1 workflows)", "節點對應已儲存（$1 個 workflow）"],
  [/^提交失败：(.+)$/, "Submit failed: $1", "提交失敗：$1"],
  [/^加载失败：(.+)$/, "Failed to load: $1", "載入失敗：$1"],
  [/^音色库加载失败：(.+)$/, "Failed to load voices: $1", "音色庫載入失敗：$1"],
  [/^示例加载失败$/, "Failed to load examples", "範例載入失敗"],
  /* 12/8 单文件版：筛选按钮把标签和计数拼成一个文本节点 */
  [/^全部 · (\d+)$/, "All · $1", "全部 · $1"],
  [/^UI 与界面 · (\d+)$/, "UI & Interfaces · $1", "UI 與介面 · $1"],
  [/^海报与排版 · (\d+)$/, "Posters & Typography · $1", "海報與排版 · $1"],
  [/^摄影与写实 · (\d+)$/, "Photography & Realism · $1", "攝影與寫實 · $1"],
  [/^图表与信息可视化 · (\d+)$/, "Charts & Infographics · $1", "圖表與資訊視覺化 · $1"],
  [/^插画与艺术 · (\d+)$/, "Illustration & Art · $1", "插畫與藝術 · $1"],
  [/^商品与电商 · (\d+)$/, "E-commerce & Product · $1", "商品與電商 · $1"],
  [/^其他应用场景 · (\d+)$/, "Other Use Cases · $1", "其他應用場景 · $1"],
  [/^品牌与标志 · (\d+)$/, "Brand & Logos · $1", "品牌與標誌 · $1"],
  [/^人物与角色 · (\d+)$/, "Characters & People · $1", "人物與角色 · $1"],
  [/^历史与古风题材 · (\d+)$/, "History & Classical Themes · $1", "歷史與古風題材 · $1"],
  [/^场景与叙事 · (\d+)$/, "Scenes & Storytelling · $1", "場景與敘事 · $1"],
  [/^建筑与空间 · (\d+)$/, "Architecture & Spaces · $1", "建築與空間 · $1"],
  [/^文档与出版物 · (\d+)$/, "Documents & Publishing · $1", "文件與出版物 · $1"],
  [/^文生视频 · (\d+)$/, "Text to Video · $1", "文生影片 · $1"],
  [/^单图生视频 · (\d+)$/, "Image to Video · $1", "單圖生影片 · $1"],
  [/^首尾帧生视频 · (\d+)$/, "First & Last Frame · $1", "首尾幀生影片 · $1"],
  [/^全能参考 · (\d+)$/, "Full Reference · $1", "全能參考 · $1"],
  [/^共 (\d+) 个示例，点击展开$/, "Show all $1 examples", "共 $1 個範例，點擊展開"],
];

let lang = "zh-CN";
let fadeTimer = null;
const SRC_TEXT = new WeakMap();
const SRC_ATTR = new WeakMap();
const ATTRS = ["placeholder", "title", "aria-label"];

function readSavedLang(){
  try {
    const v = localStorage.getItem(STORE_KEY) || document.documentElement.lang || "zh-CN";
    return LANGS.includes(v) ? v : "zh-CN";
  } catch { return "zh-CN"; }
}

export function getLang(){ return lang; }

function translateCore(core){
  const hit = DICT[core];
  if (hit) return lang === "en" ? hit[0] : hit[1];
  for (const [re, en, tw] of RULES){
    if (re.test(core)) return core.replace(re, lang === "en" ? en : tw);
  }
  return core;
}

/** 翻译一段源文本（简中）；保留首尾空白，避免破坏 HTML 排版 */
export function t(s){
  if (typeof s !== "string" || !s || lang === "zh-CN") return s;
  const lead = s.match(/^\s*/)[0];
  const trail = s.match(/\s*$/)[0];
  const core = s.slice(lead.length, s.length - trail.length);
  if (!core) return s;
  return lead + translateCore(core) + trail;
}

function translateTextNode(node){
  if (!node.data || !node.data.trim()) return;
  const p = node.parentElement;
  if (!p || p.closest("[data-no-i18n]")) return;
  let src = SRC_TEXT.get(node);
  if (src === undefined){ src = node.data; SRC_TEXT.set(node, src); }
  const out = t(src);
  if (out !== node.data) node.data = out;
}

function translateElementAttrs(el){
  if (!el.hasAttribute) return;
  let map = SRC_ATTR.get(el);
  if (!map){ map = {}; SRC_ATTR.set(el, map); }
  for (const a of ATTRS){
    if (!el.hasAttribute(a)) continue;
    if (!(a in map)) map[a] = el.getAttribute(a);
    const out = t(map[a]);
    if (el.getAttribute(a) !== out) el.setAttribute(a, out);
  }
}

function applySrcEl(el){
  const src = el.dataset ? el.dataset.i18nSrc : null;
  if (src == null) return;
  const out = t(src);
  if (el.textContent !== out) el.textContent = out;
}

/** 翻译一棵子树；新增的文本节点会把当前（简中）内容记为源文本 */
export function translateSubtree(root){
  if (!root) return;
  if (root.nodeType === 3){ translateTextNode(root); return; }
  if (root.nodeType !== 1) return;
  if (root.closest && root.closest("[data-no-i18n]")) return;

  if (root.matches("[data-i18n-src]")) applySrcEl(root);
  for (const el of root.querySelectorAll("[data-i18n-src]")) applySrcEl(el);

  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(n){
      const p = n.parentElement;
      if (!p) return NodeFilter.FILTER_REJECT;
      if (p.closest("script,style,textarea,[data-no-i18n],[data-i18n-src]")) return NodeFilter.FILTER_REJECT;
      return n.data && n.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    },
  });
  let n;
  while ((n = tw.nextNode())) translateTextNode(n);

  if (root.matches("[placeholder],[title],[aria-label]")) translateElementAttrs(root);
  for (const el of root.querySelectorAll("[placeholder],[title],[aria-label]")) translateElementAttrs(el);
}

function updateLangUi(){
  document.documentElement.lang = lang;
  document.documentElement.dataset.lang = lang;
  const short = document.getElementById("lang-short");
  if (short) short.textContent = SHORT[lang];
  const menu = document.getElementById("lang-menu");
  if (menu){
    menu.querySelectorAll("[data-lang]").forEach(b => {
      const on = b.dataset.lang === lang;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", String(on));
    });
  }
}

export function updateDocumentTitle(){
  const src = PAGE_TITLE_SRC;
  const out = t(src);
  if (document.title !== out) document.title = out;
}

/** 切换语言：180ms 淡出 → 换文 → 淡入 */
export function applyI18n(instant){
  const swap = () => {
    updateDocumentTitle();
    translateSubtree(document.body);
    updateLangUi();
  };
  if (instant || !document.body || !document.body.classList){ lang = readSavedLang(); swap(); return; }
  clearTimeout(fadeTimer);
  document.body.classList.add("i18n-fade");
  fadeTimer = setTimeout(() => {
    swap();
    requestAnimationFrame(() => document.body.classList.remove("i18n-fade"));
  }, 180);
}

export function setI18nLang(next){
  if (!LANGS.includes(next) || next === lang) return;
  lang = next;
  try { localStorage.setItem(STORE_KEY, next); } catch {}
  applyI18n(false);
}

/** 程序动态写入的中文文本：记录源文本，随语言切换重新渲染 */
export function setI18nText(el, zh){
  if (!el) return;
  el.dataset.i18nSrc = zh;
  const out = t(zh);
  if (el.textContent !== out) el.textContent = out;
}

function closeMenu(){
  const menu = document.getElementById("lang-menu");
  const btn = document.getElementById("lang-btn");
  if (menu) menu.hidden = true;
  if (btn) btn.setAttribute("aria-expanded", "false");
}

/** 初始化：绑定语言菜单、监听新增 DOM、首屏立即应用一次 */
export function initI18n(){
  lang = readSavedLang();

  const btn = document.getElementById("lang-btn");
  const menu = document.getElementById("lang-menu");
  const wrap = document.getElementById("lang-wrap");
  if (btn && menu && wrap){
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const open = menu.hidden;
      menu.hidden = !open;
      btn.setAttribute("aria-expanded", String(open));
    });
    menu.querySelectorAll("[data-lang]").forEach(b => {
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        setI18nLang(b.dataset.lang);
        closeMenu();
      });
    });
    document.addEventListener("click", (e) => { if (!wrap.contains(e.target)) closeMenu(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });
  }

  if (!window.__i18nObserver){
    window.__i18nObserver = new MutationObserver((muts) => {
      for (const m of muts){
        for (const node of m.addedNodes) translateSubtree(node);
      }
    });
    window.__i18nObserver.observe(document.body, { childList: true, subtree: true });
  }

  applyI18n(true);
}
