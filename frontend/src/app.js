/* app.js — 单文件应用（由原 7 个 part 模块合并，消除 Rollup 分块顺序问题）。 */
import "./style.css";

const $ = id => document.getElementById(id);

function toast(msg, ok = true){
  const d = document.createElement("div");
  d.className = "toast" + (ok ? "" : " err");
  d.textContent = msg;
  $("toasts").appendChild(d);
  setTimeout(() => d.remove(), 3600);
}
async function api(url, opts = {}){
  const r = await fetch(url, opts);
  if (!r.ok){
    let detail = `HTTP ${r.status}`;
    try { detail = (await r.json()).detail || detail; } catch {}
    throw new Error(detail);
  }
  return r.json();
}
function setBusy(btn, on){
  btn.disabled = on;
  const s = btn.querySelector(".spinner");
  if (s) s.hidden = !on;
}

/* ═══ PART 1: T 表 + i18n + 主题 ═══ */

/* T 表：每条 [简中, 英文, 繁中]。zh-CN 是源文本；en 走英文表；zh-TW 走繁中表。 */
const T = {
      "本机 AI 工坊": ["本机 AI 工坊","AI Media Studio","本機 AI 工坊"],
      "局域网": ["局域网","LAN","區域網路"],
      "本机 AI 工坊 — 本地 AI 音视频生成工作台": ["本机 AI 工坊 — 本地 AI 音视频生成工作台","AI Media Studio — local audio/video studio","本機 AI 工坊 — 本地音影片生成工作台"],
      "图片": ["图片","Image","圖片"],
      "视频": ["视频","Video","影片"],
      "语音": ["语音","Voice","語音"],
      "设置": ["设置","Settings","設定"],
      "任务列表": ["任务列表","Tasks","任務清單"],
      "历史": ["历史","History","歷史"],
      "点图片可放大，新任务排在最上面": ["点图片可放大，新任务排在最上面","Click an image to enlarge; new tasks on top","點圖片可放大，新任務排在最上面"],
      "点视频可播放，新任务排在最上面": ["点视频可播放，新任务排在最上面","Click a video to play; new tasks on top","點影片可播放，新任務排在最上面"],
      "点音频可播放，新任务排在最上面": ["点音频可播放，新任务排在最上面","Click audio to play; new tasks on top","點音訊可播放，新任務排在最上面"],
      "暂无历史": ["暂无历史","No history yet","尚無歷史"],
      "生成完成后会出现在这里。": ["生成完成后会出现在这里。","Results appear here when finished.","生成完成後會出現在這裡。"],
      "合成完成后会出现在这里。": ["合成完成后会出现在这里。","Results appear here when finished.","合成完成後會出現在這裡。"],
      "文生图": ["文生图","Text to Image","文生圖"],
      "编辑图片": ["编辑图片","Edit Image","編輯圖片"],
      "文生视频": ["文生视频","Text to Video","文生影片"],
      "单图生视频": ["单图生视频","Image to Video","單圖生影片"],
      "首尾帧生视频": ["首尾帧生视频","First & Last Frame","首尾幀生影片"],
      "全能参考": ["全能参考","Reference","全能參考"],
      "预置音色": ["预置音色","Preset Voices","預設音色"],
      "语音克隆": ["语音克隆","Voice Clone","語音克隆"],
      "示例提示词": ["示例提示词","Example Prompts","範例提示詞"],
      "展开 / 收起": ["展开 / 收起","Expand / Collapse","展開 / 收起"],
      "输入提示词，按发送键": ["输入提示词，按发送键","Type a prompt and hit send","輸入提示詞，按送出鍵"],
      "结果会实时显示在这里": ["结果会实时显示在这里","Results appear here in real time","結果會即時顯示在這裡"],
      "本次任务": ["本次任务","Current Task","本次任務"],
      "排队中…": ["排队中…","Queued…","排隊中…"],
      "视频排队中，可离开页面": ["视频排队中，可离开页面","Video queued — safe to leave","影片排隊中，可離開頁面"],
      "完成": ["完成","Done","完成"],
      "失败": ["失败","Failed","失敗"],
      "生成失败": ["生成失败","Generation failed","生成失敗"],
      "关闭本次任务": ["关闭本次任务","Dismiss current task","關閉本次任務"],
      "删除这条记录": ["删除这条记录","Delete this entry","刪除這條記錄"],
      "删除": ["删除","Delete","刪除"],
      "填入输入框": ["填入输入框","Fill input","填入輸入框"],
      "下载": ["下载","Download","下載"],
      "已载入输入框": ["已载入输入框","Loaded into input","已載入輸入框"],
      "已载入输入框，按发送即可复现": ["已载入输入框，按发送即可复现","Loaded — hit send to reproduce","已載入輸入框，按送出即可重現"],
      "已复制原文": ["已复制原文","Prompt copied","已複製原文"],
      "复制失败": ["复制失败","Copy failed","複製失敗"],
      "这条没有记录提示词": ["这条没有记录提示词","No prompt recorded for this","這條沒有記錄提示詞"],
      "描述你想要的画面，我们帮你生成。": ["描述你想要的画面，我们帮你生成。","Describe the scene you want and we generate it.","描述你想要的畫面，我們幫你生成。"],
      "描述画面，图片在局域网里生成。": ["描述画面，图片在局域网里生成。","Describe the scene; images render on your LAN.","描述畫面，圖片在區域網路裡生成。"],
      "局域网直连 · 数据不出内网": ["局域网直连 · 数据不出内网","LAN direct · data stays internal","區域網路直連 · 資料不出內網"],
      "描述镜头内容、运镜、光线、声音设计…": ["描述镜头内容、运镜、光线、声音设计…","Describe the shot: content, camera, light, sound design…","描述鏡頭內容、運鏡、光線、聲音設計…"],
      "输入要合成的文字，用你选/传的音色来念…": ["输入要合成的文字，用你选/传的音色来念…","Type the text to synthesize, with your chosen or uploaded voice…","輸入要合成的文字，用你選/傳的音色來念…"],
      "DUR": ["DUR","DUR","時長"],
      "SPEED": ["SPEED","SPEED","語速"],
      "VOL": ["VOL","VOL","音量"],
      "情感": ["情感","Emotion","情感"],
      "可选": ["可选","optional","選填"],
      "宽高比": ["宽高比","Aspect","長寬比"],
      "分辨率": ["分辨率","Resolution","解析度"],
      "自动": ["自动","Auto","自動"],
      "跟随原图": ["跟随原图","Match source","跟隨原圖"],
      "1K": ["1K","1K","1K"],
      "1.5K": ["1.5K","1.5K","1.5K"],
      "2K": ["2K","2K","2K"],
      "1:1": ["1:1","1:1","1:1"],
      "9:16": ["9:16","9:16","9:16"],
      "16:9": ["16:9","16:9","16:9"],
      "21:9": ["21:9","21:9","21:9"],
      "首帧": ["首帧","First frame","首幀"],
      "尾帧": ["尾帧","Last frame","尾幀"],
      "参考 1": ["参考 1","REF 1","參考 1"],
      "参考 2": ["参考 2","REF 2","參考 2"],
      "参考 3": ["参考 3","REF 3","參考 3"],
      "Z-Image-Turbo · 快速": ["Z-Image-Turbo · 快速","Z-Image-Turbo · Fast","Z-Image-Turbo · 快速"],
      "Qwen Image 2.1 · 扩写": ["Qwen Image 2.1 · 扩写","Qwen Image 2.1 · Refine","Qwen Image 2.1 · 擴寫"],
      "生成": ["生成","Generate","生成"],
      "合成": ["合成","Synthesize","合成"],
      "Z-Image 快，Qwen 2.1 稳。参考图拖进来就是编辑。": ["Z-Image 快，Qwen 2.1 稳。参考图拖进来就是编辑。","Z-Image is fast, Qwen 2.1 is solid. Drag a reference in to edit.","Z-Image 快，Qwen 2.1 穩。參考圖拖進來就是編輯。"],
      "一句提示词，短视频在本机出片。": ["一句提示词，短视频在本机出片。","One prompt, short video rendered on your machine.","一句提示詞，短影片在本機出片。"],
      "文生 / 图生视频 · 4–30 秒": ["文生 / 图生视频 · 4–30 秒","Text / Image to Video · 4–30 s","文生 / 圖生影片 · 4–30 秒"],
      "文生视频、单图驱动、首尾帧插值、全能参考四种模式。8 秒片段约 5–15 分钟。": ["文生视频、单图驱动、首尾帧插值、全能参考四种模式。8 秒片段约 5–15 分钟。","Text-to-video, single image, first/last frame and full reference modes. An 8 s clip takes about 5–15 min.","文生影片、單圖驅動、首尾幀內插、全能參考四種模式。8 秒片段約 5–15 分鐘。"],
      "挑一个声音，或者给它一段你的。": ["挑一个声音，或者给它一段你的。","Pick a voice, or give it a slice of yours.","挑一個聲音，或者給它一段你的。"],
      "预置音色库直接选人开念；也可以用「语音克隆」上传 5~15 秒人声，让模型照着这个音色念。": ["预置音色库直接选人开念；也可以用「语音克隆」上传 5~15 秒人声，让模型照着这个音色念。","Preset library: pick a voice and read — or upload 5–15 s of speech to clone it.","預設音色庫直接選人開念；也可以用「語音克隆」上傳 5~15 秒人聲，讓模型照著這個音色念。"],
      "INDEXTTS2": ["INDEXTTS2","INDEXTTS2","INDEXTTS2"],
      "预置音色 · 零样本克隆": ["预置音色 · 零样本克隆","Preset voices · zero-shot clone","預設音色 · 零樣本克隆"],
      "MINIMAX H3": ["MINIMAX H3","MINIMAX H3","MINIMAX H3"],
      "对接你自己的 ComfyUI 和 TTS。": ["对接你自己的 ComfyUI 和 TTS。","Point it at your own ComfyUI and TTS.","對接你自己的 ComfyUI 和 TTS。"],
      "运行时配置 · 保存即生效": ["运行时配置 · 保存即生效","Runtime config · applies on save","執行中設定 · 儲存即生效"],
      "服务地址": ["服务地址","Service addresses","服務位址"],
      "服务地址保存后立即生效。节点映射决定参数注入到 workflow 的哪个节点。": ["服务地址保存后立即生效。节点映射决定参数注入到 workflow 的哪个节点。","Addresses apply immediately after saving. Node maps decide which workflow node each parameter feeds.","服務位址儲存後立即生效。節點對應決定參數注入到 workflow 的哪個節點。"],
      "ComfyUI 主机": ["ComfyUI 主机","ComfyUI host","ComfyUI 主機"],
      "ComfyUI 端口": ["ComfyUI 端口","ComfyUI port","ComfyUI 端口"],
      "TTS 主机": ["TTS 主机","TTS host","TTS 主機"],
      "TTS 端口": ["TTS 端口","TTS port","TTS 端口"],
      "Workflow 文件": ["Workflow 文件","Workflow files","Workflow 檔"],
      "节点映射": ["节点映射","Node maps","節點對應"],
      "保存节点映射": ["保存节点映射","Save node maps","儲存節點對應"],
      "测试连接": ["测试连接","Test connection","測試連線"],
      "当前 6 个预置文件已随项目打包，开箱即用。换自己的 workflow 时用上传替换。": ["当前 6 个预置文件已随项目打包，开箱即用。换自己的 workflow 时用上传替换。","6 preset files ship with the project, ready to use. Replace via upload to use your own.","目前 6 個預設檔已隨專案打包，開箱即用。換自己的 workflow 時用上傳取代。"],
      "上传替换": ["上传替换","Upload to replace","上傳取代"],
      "后端未连接，列表为空（服务启动后自动填充）": ["后端未连接，列表为空（服务启动后自动填充）","Backend not connected — list is empty (fills in once the service is up)","後端未連線，清單為空（服務啟動後自動填入）"],
      "大小": ["大小","Size","大小"],
      "文件": ["文件","File","檔"],
      "操作": ["操作","Action","操作"],
      "API 文档（Swagger）": ["API 文档（Swagger）","API docs (Swagger)","API 文件（Swagger）"],
      "ComfyUI 原项目": ["ComfyUI 原项目","Original ComfyUI","ComfyUI 原專案"],
      "IndexTTS 原项目": ["IndexTTS 原项目","Original IndexTTS","IndexTTS 原專案"],
      "保存地址": ["保存地址","Save location","儲存位置"],
      "音频示例": ["音频示例","Audio Examples","音訊範例"],
      "预置音色 / 语音克隆 各两条，点「载入」可直接复现": ["预置音色 / 语音克隆 各两条，点「载入」可直接复现","Two presets and two clones — hit Load to reproduce","預設音色 / 語音克隆 各兩條，點「載入」可直接重現"],
      "下载示例参考音频": ["下载示例参考音频","Download sample reference audio","下載範例參考音訊"],
      "载入": ["载入","Load","載入"],
      "选择音色": ["选择音色","Choose voice","選擇音色"],
      "搜索音色名 / 英文键，如 小宝、小曹、bxf": ["搜索音色名 / 英文键，如 小宝、小曹、bxf","Search voice name / key, e.g. bxf","搜尋音色名 / 英文鍵，如 小宝、小曹、bxf"],
      "加载音色库…": ["加载音色库…","Loading voice library…","載入音色庫…"],
      "音色来源": ["音色来源","Voice source","音色來源"],
      "参考 1 · 可选": ["参考 1 · 可选","REF 1 · optional","參考 1 · 選填"],
      "参考 2 · 可选": ["参考 2 · 可选","REF 2 · optional","參考 2 · 選填"],
      "REF 1 · 可选": ["REF 1 · 可选","REF 1 · optional","REF 1 · 選填"],
      "REF 2 · 可选": ["REF 2 · 可选","REF 2 · optional","REF 2 · 選填"],
      "（主图必传，参考图可选，最多 3 张）": ["（主图必传，参考图可选，最多 3 张）","Main image required, up to 3 optional references","（主圖必傳，參考圖選填，最多 3 張）"],
      "图片": ["图片","Image","圖片"],
      "视频": ["视频","Video","影片"],
      "来自 提示词 文件夹的实战案例，含参考图与成片": ["来自 提示词 文件夹的实战案例，含参考图与成片","Real cases from the prompts folder, with reference images and final clips","來自 提示詞 資料夾的實戰案例，含參考圖與成片"],
      "来自": ["来自","From","來自"],
      "本机 AI 工坊 v0.2.0 · MIT": ["本机 AI 工坊 v0.2.0 · MIT","AI Media Studio v0.2.0 · MIT","本機 AI 工坊 v0.2.0 · MIT"],
      "张数": ["张数","Batch","張數"],
    re: {
      batch:  [/^张数 (\d+)$/, "Batch $1", "張數 $1"],
      t2i:    [/^文生图 · (.+)$/, "Text to Image · $1", "文生圖 · $1"],
      edit:   [/^编辑图片 · 多参考$/, "Edit Image · multi-ref", "編輯圖片 · 多參考"],
      voice:  [/^语音 · (.+)$/, "Voice · $1", "語音 · $1"],
      waited: [/^已等待 ([\d.]+)s · 通常 5~15 秒$/, "Waiting $1s · usually 5–15 s", "已等待 $1s · 通常 5~15 秒"],
      sample: [/^采样 (\d+)\/(\d+)$/, "Sampling $1/$2", "取樣 $1/$2"],
      model:  [/^加载模型…$/, "Loading model…", "載入模型…"],
      post:   [/^后处理中…$/, "Post-processing…", "後處理中…"],
      queued: [/^排队\/加载中…$/, "Queued / loading…", "排隊/載入中…"],
      err:    [/^出错$/, "Error", "出錯"],
      est:    [/^（預估）$/, " (estimate)", "（預估）"],
    },
  };

let i18nLang = document.documentElement.lang || "zh-CN";
if (!["zh-CN","zh-TW","en"].includes(i18nLang)) i18nLang = "zh-CN";
const LANG_SHORT = { "zh-CN": "简", "zh-TW": "繁", "en": "EN" };
function i18nTranslate(s, lang){
  if (!s) return s;
  const entry = T[s];
  if (entry) return lang === "en" ? entry[1] : lang === "zh-TW" ? entry[2] : entry[0];
  if (lang === "zh-CN") return s;
  for (const [re, enRep, twRep] of Object.values(T.re)){
    if (re.test(s)) return lang === "en" ? s.replace(re, enRep) : s.replace(re, twRep);
  }
  return s;
}
/* 语言切换：180ms 淡出 → 换文 → 淡入，避免瞬切的生硬感 */
const I18N_FADE_MS = 180;
let i18nBusy = false;
function applyI18n(instant){
  document.documentElement.lang = i18nLang;
  document.documentElement.dataset.lang = i18nLang;
  const doSwap = () => {
    const TR = (s) => i18nTranslate(s, i18nLang);
    const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
    const textNodes = [];
    let n;
    while ((n = tw.nextNode())) textNodes.push(n);
    for (const node of textNodes){
      if (!node.data || !node.data.trim()) continue;
      const p = node.parentElement;
      if (p && p.closest && p.closest("[data-no-i18n]")) continue;
      /* 动态文本（本次任务卡/历史卡的 .nm / .mode）：源文本存 data-src，按源翻 */
      if (p && p.dataset && p.dataset.src && (p.classList.contains("nm") || p.classList.contains("mode"))){
        const srcOut = TR(p.dataset.src);
        if (srcOut !== node.data) node.data = srcOut;
        continue;
      }
      const out = TR(node.data);
      if (out !== node.data) node.data = out;
    }
    const els = document.body.querySelectorAll("*");
    for (const el of els){
      if (el.closest("[data-no-i18n]")) continue;
      for (const a of ["placeholder", "title", "aria-label"]){
        const v = el.getAttribute(a);
        if (v == null) continue;
        const out = TR(v);
        if (out !== v) el.setAttribute(a, out);
      }
    }
    const t = TR(document.title);
    if (t !== document.title) document.title = t;
    const short = $("lang-short");
    if (short) short.textContent = LANG_SHORT[i18nLang];
    const menu = $("lang-menu");
    if (menu) menu.querySelectorAll("button").forEach(b => {
      const on = b.dataset.lang === i18nLang;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", String(on));
    });
    /* 历史卡里的动态标签（mode/nm）也重翻 */
    for (const c of document.querySelectorAll(".tcard")){
      const mode = c.querySelector(".thead .mode");
      if (mode && mode.dataset.src) mode.textContent = TR(mode.dataset.src);
      const nm = c.querySelector(".thead .nm");
      if (nm && nm.dataset.src) nm.textContent = TR(nm.dataset.src);
    }
    if (!instant) requestAnimationFrame(() => document.body.classList.remove("i18n-fade"));
  };
  if (instant || i18nBusy){ doSwap(); return; }
  i18nBusy = true;
  document.body.classList.add("i18n-fade");
  setTimeout(() => { doSwap(); i18nBusy = false; }, I18N_FADE_MS);
}
function setI18nLang(lang){
  if (!["zh-CN","zh-TW","en"].includes(lang) || lang === i18nLang) return;
  i18nLang = lang;
  localStorage.setItem("i18n-lang", lang);
  applyI18n(false);
}
/* 语言菜单交互 */
(function(){
  const btn = $("lang-btn"), menu = $("lang-menu"), wrap = $("lang-wrap");
  if (!btn || !menu || !wrap) return;
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const open = menu.hidden;
    menu.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
  });
  menu.querySelectorAll("button").forEach(b => {
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      setI18nLang(b.dataset.lang);
      menu.hidden = true;
      btn.setAttribute("aria-expanded", "false");
    });
  });
  document.addEventListener("click", (e) => {
    if (!wrap.contains(e.target)){ menu.hidden = true; btn.setAttribute("aria-expanded","false"); }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape"){ menu.hidden = true; btn.setAttribute("aria-expanded","false"); }
  });
})();
/* 主题：亮/暗切换，默认跟随系统（图标在首屏脚本里已按 data-theme 选好，这里只绑事件） */
let curTheme = document.documentElement.dataset.theme || "dark";
function applyTheme(t){
  curTheme = t;
  document.documentElement.dataset.theme = t;
  const b = $("theme-btn");
  if (b){
    b.innerHTML = t === "dark"
      ? '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>'
      : '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  }
}
(function(){
  const b = $("theme-btn");
  if (!b) return;
  applyTheme(curTheme);
  b.addEventListener("click", () => {
    const n = curTheme === "dark" ? "light" : "dark";
    localStorage.setItem("theme", n);
    applyTheme(n);
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
    if (!localStorage.getItem("theme")) applyTheme(e.matches ? "dark" : "light");
  });
})();
applyI18n(true);   /* 首屏瞬时应用，不走淡入 */

/* ═══ PART 2 ═══ 主 Tab / 分段选择器 / 示例库 */


/* ── 主 Tab ── */
function activateView(view){
  const btn = document.querySelector(`.tabs [data-view="${view}"]`);
  if (!btn || !$("view-" + view)) return;
  document.querySelectorAll(".tabs [data-view]").forEach(x => x.setAttribute("aria-selected","false"));
  document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
  btn.setAttribute("aria-selected","true");
  $("view-" + view).classList.add("active");
}
document.querySelectorAll(".tabs [data-view]").forEach(b => {
  b.addEventListener("click", () => {
    document.querySelectorAll(".tabs [data-view]").forEach(x => x.setAttribute("aria-selected","false"));
    document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
    b.setAttribute("aria-selected","true");
    $("view-" + b.dataset.view).classList.add("active");
    history.replaceState(null, "", "#" + b.dataset.view);
    window.scrollTo({top:0,behavior:"smooth"});
    if (typeof taskbarSync === "function") taskbarSync();
    if (b.dataset.view === "settings"){ loadSettings(); loadWfList(); }
  });
});
/* 支持直接用 #tts / #video / #image / #settings 打开指定页 */
if (location.hash) activateView(location.hash.slice(1));
if (typeof taskbarSync === "function") taskbarSync();

/* ── 分段选择器（宽高比/分辨率/张数）── */
function seg(id, get, set){
  const box = $(id);
  box.querySelectorAll("button").forEach(btn => {
    btn.addEventListener("click", () => {
      box.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed","false"));
      btn.setAttribute("aria-pressed","true");
      set(btn.dataset.v);
    });
  });
}
let t2i_ar="auto", t2i_res="1K", t2i_batch=1, edit_ar="auto", edit_res="1K", t2v_ar="auto", t2v_res="1K";
seg("t2i-ar", () => t2i_ar, v => t2i_ar = v);
seg("t2i-res", () => t2i_res, v => t2i_res = v);
seg("t2i-batch", () => t2i_batch, v => t2i_batch = parseInt(v,10));
seg("edit-ar", () => edit_ar, v => edit_ar = v);
seg("edit-res", () => edit_res, v => edit_res = v);
seg("t2v-ar", () => t2v_ar, v => t2v_ar = v);
seg("t2v-res", () => t2v_res, v => t2v_res = v);

/* ── 示例库（图片）── */
let exList = [], exFilter = "all";
const EX_CATS = [
  ["all", "全部"], ["ui", "UI 与界面"], ["poster", "海报与排版"], ["photo", "摄影与写实"],
  ["chart", "图表与信息可视化"], ["illustration", "插画与艺术"], ["ecom", "商品与电商"],
  ["app", "其他应用场景"], ["brand", "品牌与标志"], ["character", "人物与角色"],
  ["history", "历史与古风题材"], ["scene", "场景与叙事"], ["arch", "建筑与空间"], ["doc", "文档与出版物"],
];
async function loadExamples(){
  const grid = $("ex-grid");
  if (!grid) return;
  try {
    const r = await fetch("/static/prompts.json?v=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    exList = await r.json();
    const cnt = $("ex-cnt");
    if (cnt) cnt.textContent = exList.length;
    renderExFilter(); renderExGrid();
  } catch(e){
    const cnt = $("ex-cnt");
    if (cnt) cnt.textContent = "0";
    grid.innerHTML = `<div class="empty"><b>示例加载失败</b>${esc(e.message)}</div>`;
  }
}
function renderExFilter(){
  const box = $("ex-filter");
  const counts = {};
  exList.forEach(x => { counts[x.cat] = (counts[x.cat] || 0) + 1; });
  box.innerHTML = EX_CATS.map(([id, label]) => {
    const c = id === "all" ? exList.length : (counts[id] || 0);
    return `<button data-cat="${id}" class="${exFilter === id ? "on" : ""}">${label}${c ? " · " + c : ""}</button>`;
  }).join("");
  box.querySelectorAll("button").forEach(b => b.addEventListener("click", () => { exFilter = b.dataset.cat; renderExFilter(); renderExGrid(); }));
}
function renderExGrid(){
  const grid = $("ex-grid");
  const list = exList.filter(x => exFilter === "all" || x.cat === exFilter).slice(0, 60);
  grid.innerHTML = list.map(x => `
    <div class="ex-card" data-id="${x.id}">
      <div class="th">${x.img ? `<img src="${x.img}" alt="" loading="lazy"/>` : `<div class="ph"></div>`}</div>
      <div class="bar"><span class="nm">${esc(x.title)}</span><span class="tag">${esc(x.cat)}</span></div>
      <button class="use" data-use="${x.id}">使用</button>
    </div>`).join("");
  grid.querySelectorAll("[data-use]").forEach(b => b.addEventListener("click", () => useExample(b.dataset.use)));
}
function useExample(id){
  const x = exList.find(v => v.id === id);
  if (!x) return;
  const ta = $("t2i-prompt");
  ta.value = x.prompt || x.title; ta.focus(); ta.scrollIntoView({ block: "center", behavior: "smooth" });
  toast("已载入示例提示词，按发送即可生成");
}
$("ex-toggle").addEventListener("click", () => {
  const f = $("ex-filter"), g = $("ex-grid");
  const hidden = f.hidden;
  f.hidden = !hidden; g.hidden = !hidden;
});
loadExamples();

/* ── 示例库（视频）── */
let vexList = [], vexFilter = "all";
async function loadVideoExamples(){
  const grid = $("vex-grid");
  if (!grid) return;
  try {
    const r = await fetch("/static/video-prompts.json?v=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    /* video-prompts.json 原始字段 → 示例卡字段（cat/thumb/clip/dur/prompt/title） */
    vexList = (await r.json()).map(x => ({
      id: x.id,
      cat: x.category || "文生视频",
      title: x.title,
      prompt: x.prompt,
      dur: x.duration,
      mode: x.mode,
      aspect: x.aspect,
      thumb: (x.images && x.images[0]) || null,
      clip: x.video ? "/static/" + x.video : null,
    }));
    const cnt = $("vex-cnt");
    if (cnt) cnt.textContent = vexList.length;
    renderVexFilter(); renderVexGrid();
  } catch(e){
    const cnt = $("vex-cnt");
    if (cnt) cnt.textContent = "0";
    grid.innerHTML = `<div class="empty"><b>示例加载失败</b>${esc(e.message)}</div>`;
  }
}
function renderVexFilter(){
  const box = $("vex-filter");
  const cats = [...new Set(vexList.map(x => x.cat))];
  box.innerHTML = `<button data-cat="all" class="${vexFilter === "all" ? "on" : ""}">全部 · ${vexList.length}</button>` +
    cats.map(c => `<button data-cat="${c}" class="${vexFilter === c ? "on" : ""}">${esc(c)}</button>`).join("");
  box.querySelectorAll("button").forEach(b => b.addEventListener("click", () => { vexFilter = b.dataset.cat; renderVexFilter(); renderVexGrid(); }));
}
function renderVexGrid(){
  const grid = $("vex-grid");
  const list = vexList.filter(x => vexFilter === "all" || x.cat === vexFilter).slice(0, 30);
  grid.innerHTML = list.map(x => `
    <div class="ex-card vex" data-id="${x.id}">
      <div class="th vid">${x.thumb ? `<img src="${x.thumb}" alt="" loading="lazy"/>` : ""}${x.clip ? `<video src="${x.clip}" muted loop playsinline preload="metadata"></video>` : ""}</div>
      <div class="bar"><span class="nm">${esc(x.title)}</span><span class="tag">${esc(x.cat)}</span></div>
      <button class="use" data-use="${x.id}">使用</button>
    </div>`).join("");
  grid.querySelectorAll("[data-use]").forEach(b => b.addEventListener("click", () => useVideoExample(b.dataset.use)));
  grid.querySelectorAll("video").forEach(v => {
    v.parentElement.parentElement.addEventListener("mouseenter", () => v.play().catch(() => {}));
    v.parentElement.parentElement.addEventListener("mouseleave", () => v.pause());
  });
}
function useVideoExample(id){
  const x = vexList.find(v => v.id === id);
  if (!x) return;
  const ta = $("t2v-prompt");
  ta.value = x.prompt || x.title; ta.focus(); ta.scrollIntoView({ block: "center", behavior: "smooth" });
  if (x.dur) $("t2v-dur").value = x.dur;
  toast("已载入示例提示词，按发送即可生成");
}
$("vex-toggle").addEventListener("click", () => {
  const f = $("vex-filter"), g = $("vex-grid");
  const hidden = f.hidden;
  f.hidden = !hidden; g.hidden = !hidden;
});
loadVideoExamples();


/* ── 健康检查 ── */
async function checkHealth(){
  try {
    const d = await api("/api/health");
    srv("comfy", d.comfyui === "ok");
    srv("tts", d.tts === "ok");
  } catch { srv("comfy", false); srv("tts", false); }
}
function srv(n, ok){ $("srv-" + n).className = "srv " + (ok ? "ok" : "err"); }
checkHealth();
setInterval(checkHealth, 30000);

/* ── ComfyUI 进度：纯事件驱动（无时间兜底，便于验证 progress_state 准确性）── */
let comfyWs = null, comfyWsRetry = 0;

function setProg(pct, label){
  pct = Math.max(0, Math.min(100, Math.round(pct)));
  document.querySelectorAll(".tcard.now .tprog .bar i").forEach(el => el.style.width = pct + "%");
  document.querySelectorAll(".tcard.now .tprog .pct").forEach(el => el.textContent = pct + "%");
  if (label) document.querySelectorAll(".tcard.now .tprog .eta").forEach(el => el.textContent = label);
}
function stopProg(){ /* 无定时器，占位 */ }

/* 单次生成内的进度状态：用来区分"采样前/采样中/收尾"三个阶段，
   避免 workflow 前几个节点一 executed 就把进度条顶到 99% */
let runProg = { started: false, sampling: 0 };

function connectComfyWs(){
  const proto = location.protocol === "https:" ? "wss" : "ws";
  const wsUrl = `${proto}://${location.host}/ws/progress`;
  comfyWs = new WebSocket(wsUrl);
  comfyWs.onmessage = (e) => {
    try {
      const d = JSON.parse(e.data);
      const t = d.type, data = d.data || {};
      if (t === "progress"){
        const val = data.value, max = data.max || 1;
        runProg.started = true;
        runProg.sampling = Math.min(100, val / max * 100);
        setProg(runProg.sampling, `采样 ${val}/${max}`);
      } else if (t === "progress_state"){
        const nodes = data.nodes || {};
        for (const nid in nodes){
          const ns = nodes[nid];
          const v = ns.value || 0, m = ns.max || 1;
          if (m > 1){
            runProg.started = true;
            runProg.sampling = Math.min(100, v / m * 100);
            setProg(runProg.sampling, `采样 ${v}/${m}`);
          }
        }
      } else if (t === "executed"){
        if (runProg.started && runProg.sampling >= 99){
          setProg(99, "后处理中…");
        } else if (!runProg.started){
          setProg(0, "加载模型…");
        }
      } else if (t === "execution_success"){
        setProg(100, "完成");
        runProg = { started: false, sampling: 0 };
      } else if (t === "execution_start"){
        runProg = { started: false, sampling: 0 };
        setProg(0, "排队/加载中…");
      } else if (t === "executing" && data.node === null){
        setProg(100, "完成");
      } else if (t === "exec_error"){
        setProg(0, "出错");
      } else if (t === "result"){
        onResult(data);
      }
    } catch {}
  };
  comfyWs.onopen = () => { comfyWsRetry = 0; };
  comfyWs.onclose = () => {
    comfyWsRetry++;
    setTimeout(connectComfyWs, Math.min(30000, 1000 * comfyWsRetry));
  };
}
connectComfyWs();

/* ── 本次任务卡：任务列表顶部那张，生成中 / 完成 / 失败 都落在这里 ── */
let aTimer = null;
function astageStop(){ if (aTimer){ clearInterval(aTimer); aTimer = null; } }

function nowTaskCard(kind, label, opts){
  opts = opts || {};
  const gridId = kind === "video" ? "v-history-body" : kind === "audio" ? "tts-history-body" : "history-body";
  const grid = $(gridId);
  grid.querySelector(".tcard.now")?.remove();
  grid.querySelector(".empty")?.remove();
  const dur = opts.duration ? ` · ${opts.duration}s` : "";
  const waitHint = kind === "audio" ? "通常 5~15 秒" : kind === "video" ? "视频排队中，可离开页面" : "排队中…";
  const T = (s) => i18nTranslate(s, i18nLang);
  const card = document.createElement("article");
  card.className = "tcard now";
  card.innerHTML = `
    <div class="thead"><span class="mode">${T("本次任务")}</span><span class="nm" data-src="${esc(label)}">${esc(label)}</span>
      <button class="del" title="${T("关闭本次任务")}" aria-label="${T("关闭")}">✕</button></div>
    <div class="tmeta">${new Date().toLocaleString("zh-CN", { hour12: false })}${dur}</div>
    <div class="tprog">
      <div class="bar"><i></i></div>
      <div class="row"><span class="pct">0%</span><span class="eta">${T(waitHint)}</span></div>
    </div>`;
  card.querySelector(".del").addEventListener("click", (e) => {
    e.stopPropagation();
    card.classList.remove("now");
    card.classList.add("done");
    card.querySelector(".tprog")?.remove();
  });
  grid.prepend(card);
  openTaskbar(gridId);
  if (kind === "audio"){
    const t0 = Date.now();
    astageStop();
    aTimer = setInterval(() => {
      const el = card.querySelector(".tprog .eta");
      if (!el || !card.classList.contains("now")){ astageStop(); return; }
      el.textContent = `已等待 ${((Date.now() - t0) / 1000).toFixed(1)}s · 通常 5~15 秒`;
    }, 200);
  }
  return card;
}

/* 旧舞台函数：保持调用方签名，内部全部改为"no-op + 让本次任务卡接管" */
function stageBusy(label){ nowTaskCard("image", label); }
function vstageBusy(label){ nowTaskCard("video", label, { duration: $("t2v-dur") ? $("t2v-dur").value : "" }); }
function astageBusy(label){ nowTaskCard("audio", label); }
function setStageVideo(){ }
function setStageAudio(){ astageStop(); }
/* 完成不留痕：结果卡已由 onResult 的 stream.add 落地，本次任务卡直接移除 */
function stageDone(kind){
  $(kind === "video" ? "v-history-body" : kind === "audio" ? "tts-history-body" : "history-body")
    .querySelector(".tcard.now")?.remove();
  astageStop();
}
function stageFailed(kind, msg){
  const gridId = kind === "video" ? "v-history-body" : kind === "audio" ? "tts-history-body" : "history-body";
  const card = $(gridId).querySelector(".tcard.now");
  if (kind === "audio") astageStop();
  if (card){
    card.classList.remove("now");
    card.classList.add("failed");
    const T = (s) => i18nTranslate(s, i18nLang);
    const prog = card.querySelector(".tprog");
    if (prog) prog.outerHTML = `<div class="tfail">${T("生成失败")}：${esc(msg || "请查看后端日志")}</div>`;
    const mode = card.querySelector(".thead .mode");
    if (mode) mode.textContent = T("失败");
  }
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/* ── 任务列表：收放（贴最右侧的独立边栏）── */
function taskbarSync(){
  const active = document.querySelector(".view.active .taskbar");
  const open = active ? !active.classList.contains("collapsed") : false;
  document.body.classList.toggle("tb-open", open);
}
document.querySelectorAll(".taskbar .handle").forEach(h => {
  h.addEventListener("click", () => {
    h.closest(".taskbar").classList.toggle("collapsed");
    taskbarSync();
  });
});
/* 生成时自动展开当前视图的任务列表 */
function openTaskbar(gridId){
  const map = { "history-body": "i-taskbar", "v-history-body": "v-taskbar", "tts-history-body": "a-taskbar" };
  const tb = $(map[gridId]);
  if (!tb) return;
  if (tb.classList.contains("collapsed")){
    tb.classList.remove("collapsed");
    taskbarSync();
  }
}


/* ── 视频模式（part6 在下方定义 VMODES，这里先声明供 onResult 引用）── */
const VMODES = {
  text2vid:  { label: "文生视频",   slots: [] },
  img2vid:   { label: "单图生视频", slots: [0] },
  firstlast: { label: "首尾帧生视频", slots: [0, 1] },
  reference: { label: "全能参考",   slots: [0, 1, 2] },
};
let vmode = "text2vid";

/* ── 结果落地（HTTP 响应 + WS 推送共用，按 url 去重）── */
const streams = {};
const resultMeta = {};
const renderedResults = new Set();
const lastSubmit = { image: "", video: "", audio: "", audioVoice: "" };
lastSubmit.imageChips = []; lastSubmit.videoChips = [];
function onResult(d){
  if (!d || !d.url || renderedResults.has(d.url)) return;
  renderedResults.add(d.url);
  const kind = d.kind || "video";
  if (kind === "video"){
    const label = VMODES[vmode] ? VMODES[vmode].label : "视频";
    const dur = d.duration || $("t2v-dur").value;
    const meta = { prompt: lastSubmit.video, duration: Number(dur) || 0, modeLabel: "H3 · " + label,
      chips: [label, t2v_ar === "auto" ? "自动比例" : t2v_ar, t2v_res, dur + "s"] };
    stream("v-history-body","video").add(d.url, d.filename, label, meta);
    stageDone("video");
    setBusy($("t2v-go"), false);
  } else if (kind === "image"){
    const meta = { prompt: lastSubmit.image, modeLabel: (lastSubmit.imageChips && lastSubmit.imageChips[0]) || "图片",
      chips: lastSubmit.imageChips || [] };
    stream("history-body","image").add(d.url, d.filename, "图片", meta);
    stageDone("image");
    setBusy($("t2i-go"), false);
  } else if (kind === "audio"){
    const localTag = (d.text && d.text === lastSubmit.audio) ? lastSubmit.audioVoice : "";
    const vtag = localTag || d.voice || "语音";
    const txt = d.text || lastSubmit.audio || "";
    const meta = { prompt: txt, modeLabel: vtag, chips: [vtag, "WAV"], kind: "audio", voice: vtag };
    stream("tts-history-body","audio").add(d.url, d.filename, vtag, meta);
    stageDone("audio");
    setBusy($("tts-go"), false);
  }
}

/* ── 大图预览 lightbox ── */
function openLightbox(url, cap){
  const lb = document.createElement("div");
  lb.className = "lightbox";
  lb.innerHTML = `<img src="${url}" alt="${cap||""}"/>` + (cap ? `<div class="cap">${esc(cap)}</div>` : "");
  lb.addEventListener("click", () => lb.remove());
  document.body.appendChild(lb);
}
document.addEventListener("keydown", e => { if (e.key === "Escape") document.querySelectorAll(".lightbox").forEach(l => l.remove()); });

/* ── 结果预览弹窗（图片/视频历史卡共用：大图 + 原始提示词 + 载入/复制）── */
function fillFromResult(url, quiet){
  const m = resultMeta[url];
  if (!m || !m.prompt) return toast("这条没有记录提示词", false);
  if (m.kind === "audio"){
    document.querySelector('.tabs [data-view="tts"]').click();
    const ta = $("tts-text");
    ta.value = m.prompt; ta.focus(); ta.scrollIntoView({ block: "center", behavior: "smooth" });
    const vname = m.chips && m.chips[0] ? m.chips[0] : "";
    const hit = voiceLib.all.find(v => v.name === vname);
    if (hit && ttsMode.cur === "preset") pickVoice(hit.key);
    if (!quiet) toast(hit ? `已载入文字和音色「${hit.name}」，按发送即可复现` : "已载入文字，音色请重新选择或上传");
    else toast("已载入输入框");
    return;
  }
  if (m.kind === "video"){
    document.querySelector('.tabs [data-view="video"]').click();
    const ta = $("t2v-prompt");
    ta.value = m.prompt; ta.focus(); ta.scrollIntoView({ block: "center", behavior: "smooth" });
    if (m.dur) $("t2v-dur").value = m.dur;
  } else {
    document.querySelector('.tabs [data-view="image"]').click();
    const ta = $("t2i-prompt");
    ta.value = m.prompt; ta.focus(); ta.scrollIntoView({ block: "center", behavior: "smooth" });
  }
  if (!quiet) toast("已载入输入框，按发送即可复现");
  else toast("已载入输入框");
}
function copyResultPrompt(url){
  const m = resultMeta[url];
  if (!m || !m.prompt) return toast("这条没有记录提示词", false);
  navigator.clipboard.writeText(m.prompt).then(() => toast("已复制原文")).catch(() => toast("复制失败", false));
}
function openResultPop(url){
  const m = resultMeta[url] || { url, name: url.split("/").pop(), kind: "image" };
  const isVid = m.kind === "video";
  const isAudio = m.kind === "audio";
  const pop = document.createElement("div");
  pop.className = "prompt-pop";
  const media = isVid
    ? `<video src="${url}" controls autoplay playsinline></video>`
    : isAudio
      ? `<div class="a-pop"><div class="a-pop-ico"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 12h2m3-7a11 11 0 0 1 0 14m4-17a16 16 0 0 1 0 20m4-23a21 21 0 0 1 0 26"/></svg></div><audio src="${url}" controls autoplay></audio></div>`
      : `<img src="${url}" alt="${esc(m.name || '')}"/>`;
  pop.innerHTML = `
    <div class="img-side">${media}</div>
    <div class="info-side">
      <div class="meta">${(m.chips || []).filter(Boolean).map(c => `<span class="tag">${esc(c)}</span>`).join("")}${m.at ? `<span class="src">${new Date(m.at).toLocaleString("zh-CN", { hour12: false })}</span>` : ""}</div>
      <div class="prompt-label">原始提示词</div>
      <pre>${esc(m.prompt || "（这条没有记录提示词）")}</pre>
      <div class="pf">
        <button class="btn act-fill" ${m.prompt ? "" : "disabled"}>✎ 载入输入框</button>
        <button class="btn act-copy" ${m.prompt ? "" : "disabled"}>⧉ 复制原文</button>
        <button class="btn act-dl">⬇ 下载</button>
        <button class="btn btn-ghost x" style="margin-left:auto">关闭</button>
      </div>
    </div>`;
  pop.addEventListener("click", e => { if (e.target === pop) pop.remove(); });
  pop.querySelector(".x").onclick = () => pop.remove();
  pop.querySelector(".act-fill").onclick = () => { fillFromResult(url); pop.remove(); };
  pop.querySelector(".act-copy").onclick = () => copyResultPrompt(url);
  pop.querySelector(".act-dl").onclick = () => {
    const a = document.createElement("a");
    a.href = url; a.download = m.name; a.click();
  };
  document.body.appendChild(pop);
}

/* ── 页面就绪 ── */
restoreHistory();


/* ── 结果流 ──（streams / resultMeta 已在 part4 声明）── */
/* 历史持久化：刷新后按 localStorage 重建（媒体是后端静态文件，url 仍有效） */
const HIST_KEY = "ams-history";
const HIST_MAX = 60;
function histLoad(){
  try { const a = JSON.parse(localStorage.getItem(HIST_KEY)); return Array.isArray(a) ? a : []; }
  catch { return []; }
}
function histSave(list){
  try { localStorage.setItem(HIST_KEY, JSON.stringify(list.slice(0, HIST_MAX))); } catch {}
}
function histAdd(info){
  const list = histLoad().filter(x => x.url !== info.url);
  list.unshift(info);
  histSave(list);
}
function histRemove(url){
  histSave(histLoad().filter(x => x.url !== url));
}
/* 重建一张历史卡（与 add() 共用渲染逻辑） */
function renderHistCard(grid, info){
  resultMeta[info.url] = info;
  const at = new Date(info.at).toLocaleString("zh-CN", { hour12: false });
  const dur = info.duration ? ` · ${info.duration}s` : "";
  const kind = info.kind;
  const mode = info.modeLabel || (kind === "video" ? "视频" : kind === "audio" ? "语音" : "图片");
  let media;
  if (kind === "video") media = `<video src="${info.url}" controls preload="metadata" playsinline></video>
    <div class="pp"><span><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span></div>`;
  else if (kind === "audio") media = `<audio src="${info.url}" controls></audio>`;
  else media = `<img src="${info.url}" alt="${esc(info.name)}" loading="lazy"/>`;
  const card = document.createElement("article");
  card.className = "tcard";
  card.innerHTML = `
    <div class="thead"><span class="mode" data-src="${esc(mode)}">${esc(mode)}</span><span class="nm" data-src="${esc(info.name)}">${esc(info.name)}</span>
      <button class="del" title="删除这条记录" aria-label="删除">删除</button></div>
    <div class="tmeta">${at}${dur}</div>
    <div class="tmedia${kind === "audio" ? " audio" : ""}">${media}</div>
    <div class="tacts">
      <button class="act-fill" title="提示词载入输入框" ${info.prompt ? "" : "disabled"}>✎ 填入输入框</button>
      <button class="act-dl" title="下载文件">⬇ 下载</button>
      <button class="act-del" title="删除这条记录">🗑 删除</button>
    </div>`;
  const url = info.url, name = info.name;
  card.querySelector(".act-dl").addEventListener("click", (e) => {
    e.stopPropagation();
    const a = document.createElement("a");
    a.href = url; a.download = name; a.click();
  });
  card.querySelector(".act-fill").addEventListener("click", (e) => {
    e.stopPropagation(); fillFromResult(url, true);
  });
  const del = () => {
    card.remove(); delete resultMeta[url]; histRemove(url);
    const s = streams[grid.id];
    if (s){ s.n = Math.max(0, s.n - 1); s.sync(); }
  };
  card.querySelector(".del").addEventListener("click", (e) => { e.stopPropagation(); del(); });
  card.querySelector(".act-del").addEventListener("click", (e) => { e.stopPropagation(); del(); });
  const vidEl = card.querySelector("video");
  if (vidEl){
    vidEl.addEventListener("mouseenter", () => { vidEl.play().catch(() => {}); });
    vidEl.addEventListener("mouseleave", () => { vidEl.pause(); });
    vidEl.addEventListener("click", (e) => e.stopPropagation());
  }
  const imgEl = card.querySelector("img");
  if (imgEl) imgEl.addEventListener("click", (e) => { e.stopPropagation(); openResultPop(url); });
  grid.prepend(card);
}
/* 刷新后重建历史（在 DOM ready 时调用一次） */
function restoreHistory(){
  Object.values(streams).forEach(s => s.sync());
  const list = histLoad();
  const byGrid = { "history-body": [], "v-history-body": [], "tts-history-body": [] };
  for (const info of list){
    const g = info.kind === "video" ? "v-history-body" : info.kind === "audio" ? "tts-history-body" : "history-body";
    if (byGrid[g]) byGrid[g].push(info);
  }
  for (const [gid, items] of Object.entries(byGrid)){
    const grid = $(gid);
    if (!grid || !items.length) continue;
    grid.querySelector(".empty")?.remove();
    for (const info of items){ renderHistCard(grid, info); }
    const s = streams[gid];
    if (s){ s.n = items.length; s.sync(); }
  }
}
function stream(id, kind){
  if (streams[id]) return streams[id];
  const grid = $(id);
  const s = { grid, n: grid.querySelectorAll(".tcard:not(.now)").length,
    add(url, name, tag, meta){
      grid.querySelector(".empty")?.remove();
      const info = Object.assign({ url, name, kind, tag, at: new Date() }, meta || {});
      histAdd(info);
      renderHistCard(grid, info);
      this.n++; this.sync();
    },
    busy(label){
      if (kind === "image") stageBusy(label);
      if (kind === "video") vstageBusy(label);
      if (kind === "audio") astageBusy(label);
      return { remove(){} };
    },
    clear(){
      grid.innerHTML = "";
      this.n = 0; this.sync();
      histSave(histLoad().filter(x => x.kind !== kind));
    },
    sync(){
      const cntMap = {
        "history-body": "hist-n",
        "v-history-body": "v-hist-n",
        "tts-history-body": "a-hist-n",
      };
      const cntId = cntMap[id];
      if (cntId){ const el = $(cntId); if (el) el.textContent = this.n > 0 ? "· " + this.n : ""; }
      const cntEl = $(id + "-cnt");
      if (cntEl) cntEl.textContent = this.n;
      const clrEl = $(id + "-clr");
      if (clrEl) clrEl.hidden = this.n === 0;
    }
  };
  streams[id] = s;
  return s;
}


/* ── 文生图 ── */
$("t2i-go").addEventListener("click", async () => {
  const prompt = $("t2i-prompt").value.trim();
  if (!prompt) return toast("请输入提示词", false);
  const model = $("t2i-model").value;
  const fd = new FormData();
  fd.append("prompt", prompt);
  fd.append("model", model);
  fd.append("aspect_ratio", t2i_ar);
  fd.append("resolution", t2i_res);
  fd.append("batch", t2i_batch);
  fd.append("refine", model === "qwen2.1" ? "true" : "false");
  const btn = $("t2i-go");
  setBusy(btn, true);
  const modelLabel = model === "z-image" ? "Z-Image" : "Qwen 2.1";
  const cell = stream("history-body","image").busy("文生图 · " + modelLabel);
  lastSubmit.image = prompt;
  lastSubmit.imageChips = [modelLabel, t2i_ar, t2i_res, "张数 " + t2i_batch];
  try {
    const d = await api("/api/image/text2img", { method:"POST", body: fd });
    cell.remove();
  } catch(e){ cell.remove(); stageFailed("image", e.message); toast(e.message, false); }
  setBusy(btn, false);
});

/* ── 编辑图片（多图）── */
const editFiles = [null, null, null];
document.querySelectorAll(".edit-slot").forEach((slot, i) => {
  const drop = slot.querySelector(".drop");
  const inp = slot.querySelector("input[type=file]");
  drop.addEventListener("click", () => inp.click());
  drop.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", e => {
    e.preventDefault(); drop.classList.remove("over");
    const f = e.dataTransfer.files[0];
    if (f && f.type.startsWith("image/")) setEditFile(i, f);
  });
  inp.addEventListener("change", () => { if (inp.files[0]) setEditFile(i, inp.files[0]); });
});
function setEditFile(i, f){
  editFiles[i] = f;
  const slot = document.querySelectorAll(".edit-slot")[i];
  const drop = slot.querySelector(".drop");
  drop.classList.add("has");
  const img = drop.querySelector("img") || document.createElement("img");
  img.src = URL.createObjectURL(f);
  drop.appendChild(img);
  const cap = slot.querySelector(".cap");
  if (cap) cap.textContent = f.name.slice(0, 18);
}
$("edit-go").addEventListener("click", async () => {
  if (!editFiles[0]) return toast("请先上传主图", false);
  const prompt = $("edit-prompt").value.trim();
  if (!prompt) return toast("请输入修改方向", false);
  const fd = new FormData();
  fd.append("file", editFiles[0]);
  if (editFiles[1]) fd.append("file_1", editFiles[1]);
  if (editFiles[2]) fd.append("file_2", editFiles[2]);
  fd.append("prompt", prompt);
  fd.append("aspect_ratio", edit_ar);
  fd.append("resolution", edit_res);
  fd.append("refine", "true");
  const btn = $("edit-go");
  setBusy(btn, true);
  const cell = stream("history-body","image").busy("编辑图片" + (editFiles[1]||editFiles[2] ? " · 多参考" : ""));
  lastSubmit.image = prompt;
  lastSubmit.imageChips = ["Qwen 2.1 编辑", edit_ar, edit_res];
  try {
    const d = await api("/api/image/img2img", { method:"POST", body: fd });
    cell.remove();
  } catch(e){ cell.remove(); stageFailed("image", e.message); toast(e.message, false); }
  setBusy(btn, false);
});

/* ── 视频 ──（VMODES/vmode 已在 part4 定义）── */
const vFiles = [null, null, null];
document.querySelectorAll("[data-vmode]").forEach(b => {
  b.addEventListener("click", () => {
    vmode = b.dataset.vmode;
    document.querySelectorAll("[data-vmode]").forEach(x => x.setAttribute("aria-selected", String(x === b)));
    const slots = $("v-slots");
    slots.hidden = VMODES[vmode].slots.length === 0;
    VMODES[vmode].slots.forEach((i, idx) => {
      const cap = $("v-slotcap-" + i);
      if (cap) cap.textContent = i === 0 ? (vmode === "firstlast" ? "首帧" : "参考图") : i === 1 ? (vmode === "firstlast" ? "尾帧" : "参考图") : "参考 3";
    });
  });
});
VMODES[vmode].slots.forEach(i => {
  const drop = $("v-slot-" + i);
  const inp = $("v-file-" + i);
  drop.addEventListener("click", () => inp.click());
  drop.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", e => {
    e.preventDefault(); drop.classList.remove("over");
    const f = e.dataTransfer.files[0];
    if (f && f.type.startsWith("image/")) setVFile(i, f);
  });
  inp.addEventListener("change", () => { if (inp.files[0]) setVFile(i, inp.files[0]); });
});
function setVFile(i, f){
  vFiles[i] = f;
  const drop = $("v-slot-" + i);
  drop.classList.add("has");
  const img = drop.querySelector("img") || document.createElement("img");
  img.src = URL.createObjectURL(f);
  drop.appendChild(img);
}
$("t2v-go").addEventListener("click", async () => {
  const prompt = $("t2v-prompt").value.trim();
  if (!prompt) return toast("请输入提示词", false);
  const fd = new FormData();
  fd.append("mode", vmode);
  fd.append("prompt", prompt);
  fd.append("duration", $("t2v-dur").value);
  fd.append("aspect_ratio", t2v_ar);
  fd.append("resolution", t2v_res);
  VMODES[vmode].slots.forEach(i => {
    if (vFiles[i]) fd.append("file_" + i, vFiles[i]);
  });
  const btn = $("t2v-go");
  setBusy(btn, true);
  const label = VMODES[vmode].label;
  const cell = stream("v-history-body","video").busy(label);
  lastSubmit.video = prompt;
  try {
    const d = await api("/api/video/generate", { method:"POST", body: fd });
    onResult({ kind:"video", url:d.url, filename:d.filename, duration:$("t2v-dur").value });
  } catch(e){ stageFailed("video", e.message); toast(e.message, false); }
  setBusy(btn, false);
});


/* ── 语音 ── */
const voiceLib = { all: [] };
let ttsMode = { cur: "preset" };
let curVoice = { key: "", name: "" };
const aexList = [
  { name: "预置音色 · 小宝", voice: "bxf", text: "大家好，我是小宝，欢迎使用本机 AI 工坊。" },
  { name: "预置音色 · 小曹", voice: "cyj", text: "这条语音用预置音色直接生成，点载入可以复现。" },
  { name: "语音克隆 · 参考音色01", voice: "示例音色01", ref: "示例音色01.wav", text: "这条语音用上传的参考音频克隆音色生成。" },
  { name: "语音克隆 · 参考音色02", voice: "示例音色02", ref: "示例音色02.wav", text: "上传五到十五秒的干净人声，模型就会照着这个音色念。" },
];
async function loadVoices(){
  const box = $("vp-grid");
  if (!box) return;
  try {
    const d = await api("/api/voices");
    voiceLib.all = d.voices || [];
    renderVoiceGrid();
  } catch(e){
    box.innerHTML = `<div class="vp-empty">音色库加载失败：${esc(e.message)}</div>`;
  }
}
function renderVoiceGrid(){
  const box = $("vp-grid");
  if (!box) return;
  const q = ($("vp-search").value || "").trim().toLowerCase();
  const list = voiceLib.all.filter(v => !q || v.name.toLowerCase().includes(q) || v.key.toLowerCase().includes(q));
  const cnt = $("vp-cnt");
  if (cnt) cnt.textContent = q ? `${list.length} / ${voiceLib.all.length}` : String(voiceLib.all.length);
  if (!list.length){ box.innerHTML = `<div class="vp-empty">没有匹配的音色</div>`; return; }
  box.innerHTML = list.map(v =>
    `<button class="vp-item${curVoice.key === v.key ? " on" : ""}" data-k="${esc(v.key)}" title="试听">
       ${esc(v.name)}<small>${esc(v.key)}</small>
       <span class="vp-play" title="试听"><svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span>
     </button>`
  ).join("");
  box.querySelectorAll(".vp-item").forEach(b => b.addEventListener("click", (e) => {
    const play = e.target.closest(".vp-play");
    if (play){
      e.stopPropagation();
      previewVoice(b.dataset.k, b);
      return;
    }
    pickVoice(b.dataset.k);
  }));
}
let voicePreviewEl = null;
function previewVoice(key, btn){
  if (voicePreviewEl){ voicePreviewEl.pause(); voicePreviewEl = null; }
  const v = voiceLib.all.find(x => x.key === key);
  if (!v || !v.url) return;
  const a = new Audio(v.url);
  voicePreviewEl = a;
  btn.classList.add("playing");
  a.onended = () => { btn.classList.remove("playing"); voicePreviewEl = null; };
  a.onerror = () => { btn.classList.remove("playing"); voicePreviewEl = null; };
  a.play().catch(() => { btn.classList.remove("playing"); voicePreviewEl = null; });
}
function pickVoice(key){
  const v = voiceLib.all.find(x => x.key === key);
  if (!v) return;
  curVoice = { key: v.key, name: v.name };
  const cur = $("vp-cur");
  if (cur) cur.textContent = v.name;
  renderVoiceGrid();
}
(function(){
  const toggle = $("vp-toggle");
  if (!toggle) return;
  toggle.addEventListener("click", (e) => {
    e.stopPropagation();
    const b = $("vp-body");
    b.hidden = !b.hidden;
    if (!b.hidden){ loadVoices(); const s = $("vp-search"); if (s) s.focus(); }
  });
  document.addEventListener("click", (e) => {
    const b = $("vp-body");
    if (!b.hidden && !b.contains(e.target) && !e.target.closest("#vp-toggle")) b.hidden = true;
  });
  const search = $("vp-search");
  if (search){
    search.addEventListener("input", renderVoiceGrid);
    search.addEventListener("keydown", (e) => { if (e.key === "Escape") $("vp-body").hidden = true; });
  }
})();
let ttsRefFile = null;
(function(){
  const ref = $("tts-ref");
  if (ref) ref.addEventListener("change", () => { ttsRefFile = ref.files[0] || null; });
})();
document.querySelectorAll("#tts-modes [data-tmode]").forEach(b => {
  b.addEventListener("click", () => {
    ttsMode.cur = b.dataset.tmode;
    document.querySelectorAll("#tts-modes [data-tmode]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    const vt = $("vp-toggle");
    if (vt) vt.hidden = ttsMode.cur !== "preset";
    const cc = $("tts-clone-chip");
    if (cc) cc.hidden = ttsMode.cur !== "clone";
  });
});
$("tts-go").addEventListener("click", async () => {
  const text = $("tts-text").value.trim();
  if (!text) return toast("请输入要合成的文字", false);
  const fd = new FormData();
  fd.append("text", text);
  fd.append("speed", $("tts-speed").value || "1.0");
  fd.append("volume", $("tts-vol").value || "1.0");
  fd.append("emotion", $("tts-emo").value || "");
  if (ttsMode.cur === "clone"){
    if (!ttsRefFile) return toast("请先上传一段 5~15 秒的参考人声", false);
    fd.append("prompt_audio", ttsRefFile);
  } else {
    if (!curVoice.key) return toast("请先从音色库里选一个音色", false);
    fd.append("voice_key", curVoice.key);
  }
  const btn = $("tts-go");
  setBusy(btn, true);
  stream("tts-history-body","audio").busy("语音 · " + (ttsMode.cur === "preset" ? curVoice.name : "语音克隆"));
  lastSubmit.audio = text;
  lastSubmit.audioVoice = ttsMode.cur === "preset" ? curVoice.name : "语音克隆";
  try {
    await api("/api/tts", { method: "POST", body: fd });
  } catch(e){ stageFailed("audio", e.message); toast(e.message, false); }
  setBusy(btn, false);
});

/* ── 音频示例 ── */
function renderAudioExamples(){
  const grid = $("aex-grid");
  if (!grid) return;
  const cnt = $("aex-cnt");
  if (cnt) cnt.textContent = aexList.length;
  grid.innerHTML = aexList.map((x, i) => `
    <div class="aex-card" data-i="${i}">
      <span class="aex-badge" title="${x.ref ? "克隆" : "预置"}">${x.ref ? "克隆" : "预置"}</span>
      <div class="bd">
        <div class="tt">${esc(x.name)}</div>
        <div class="tx">${esc(x.text)}</div>
      </div>
      <button class="use2" data-use="${i}">载入</button>
    </div>`).join("");
  grid.querySelectorAll(".use2").forEach(b => b.addEventListener("click", () => {
    const x = aexList[+b.dataset.use];
    document.querySelector('.tabs [data-view="tts"]').click();
    const ta = $("tts-text");
    ta.value = x.text; ta.focus();
    if (x.voice){
      if (x.ref){
        document.querySelector('#tts-modes [data-tmode="clone"]').click();
        toast("已载入文字，参考音频请重新选择");
      } else {
        document.querySelector('#tts-modes [data-tmode="preset"]').click();
        const v = voiceLib.all.find(v => v.key === x.voice);
        if (v) pickVoice(v.key);
        else toast("音色库未加载完成，请重新选择音色", false);
      }
    }
    if (!x.ref) toast("已载入文字和音色，按发送即可复现");
  }));
}
renderAudioExamples();

/* ── 设置 ── */
let settingsCache = null;
async function loadSettings(){
  try {
    const d = await api("/api/config");
    settingsCache = d;
    $("cfg-ch").value = d.comfyui_host || "";
    $("cfg-cp").value = d.comfyui_port || "";
    $("cfg-th").value = d.tts_host || "";
    $("cfg-tp").value = d.tts_port || "";
    renderNodeMaps(d.workflows || {});
  } catch(e){
    renderNodeMaps({});
  }
}
function renderNodeMaps(wf){
  const box = $("node-maps");
  if (!box) return;
  const rows = [];
  for (const [key, w] of Object.entries(wf)){
    if (!w || !w.nodes) continue;
    for (const [param, node] of Object.entries(w.nodes)){
      rows.push({ wf: key, label: w.label || key, param, node: String(node) });
    }
  }
  if (!rows.length){ box.innerHTML = `<div class="hint">暂无节点映射（后端配置里未设置）</div>`; return; }
  box.innerHTML = rows.map((r, i) => `
    <div class="nm-row" data-i="${i}">
      <span class="nm-wf" title="${esc(r.label)}">${esc(r.wf)}.${esc(r.param)}</span>
      <input type="text" class="nm-v" value="${esc(r.node)}" aria-label="${esc(r.param)} 节点映射"/>
    </div>`).join("");
  box._rows = rows;
}
$("cfg-save").addEventListener("click", async () => {
  const body = {
    comfyui_host: $("cfg-ch").value.trim(),
    comfyui_port: parseInt($("cfg-cp").value, 10),
    tts_host: $("cfg-th").value.trim(),
    tts_port: parseInt($("cfg-tp").value, 10),
  };
  try {
    const d = await api("/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    settingsCache = d;
    toast("地址已保存，立即生效");
    checkHealth();
  } catch(e){ toast(e.message, false); }
});
$("cfg-test").addEventListener("click", async () => {
  toast("测试连接中…");
  try {
    const d = await api("/api/health");
    toast(`ComfyUI：${d.comfyui}　IndexTTS：${d.tts}`, d.comfyui === "ok" && d.tts === "ok");
  } catch(e){ toast(e.message, false); }
});
$("nodes-save").addEventListener("click", async () => {
  const box = $("node-maps");
  const byWf = {};
  box.querySelectorAll(".nm-row").forEach(row => {
    const r = box._rows[+row.dataset.i];
    if (!r) return;
    const v = row.querySelector(".nm-v").value.trim() || r.node;
    (byWf[r.wf] = byWf[r.wf] || {})[r.param] = v;
  });
  for (const [wf, nodes] of Object.entries(byWf)){
    try {
      await api("/api/config/workflows/" + encodeURIComponent(wf), {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nodes }),
      });
    } catch(e){ toast(`${wf}：${e.message}`, false); return; }
  }
  toast("节点映射已保存");
  loadSettings();
});
async function loadWfList(){
  const tbody = $("wf-tbody");
  if (!tbody) return;
  try {
    const d = await api("/api/workflows");
    const list = d.workflows || d || [];
    if (!list.length){ tbody.innerHTML = `<tr><td colspan="3" style="color:var(--ink-3)">后端未连接，列表为空（服务启动后自动填充）</td></tr>`; return; }
    tbody.innerHTML = list.map(w => {
      const name = typeof w === "string" ? w : w.name;
      const size = (typeof w === "object" && w.size) ? Math.round(w.size / 1024) + " KB" : "";
      return `<tr>
        <td style="font-family:var(--mono);font-size:12px">${esc(name)}</td>
        <td style="color:var(--ink-3);font-size:12px">${esc(size)}</td>
        <td><button class="btn btn-sm btn-ghost wf-fetch" data-f="${esc(name)}">下载</button></td>
      </tr>`;
    }).join("");
    tbody.querySelectorAll(".wf-fetch").forEach(b => b.addEventListener("click", async () => {
      try {
        const r = await fetch("/api/workflows/" + encodeURIComponent(b.dataset.f));
        if (!r.ok) throw new Error("HTTP " + r.status);
        const a = document.createElement("a");
        a.href = URL.createObjectURL(await r.blob());
        a.download = b.dataset.f; a.click();
      } catch(e){ toast(e.message, false); }
    }));
  } catch(e){
    tbody.innerHTML = `<tr><td colspan="3" style="color:var(--ink-3)">加载失败：${esc(e.message)}</td></tr>`;
  }
}
$("wf-up").addEventListener("click", () => $("wf-file").click());
$("wf-file").addEventListener("change", async () => {
  const f = $("wf-file").files[0];
  if (!f) return;
  const fd = new FormData();
  fd.append("file", f);
  try {
    await api("/api/workflows/upload", { method: "POST", body: fd });
    toast(`已上传 ${f.name}`);
    loadWfList();
  } catch(e){ toast(e.message, false); } finally {
    $("wf-file").value = "";
  }
});
loadVoices();
