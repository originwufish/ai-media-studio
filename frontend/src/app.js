/* app.js — 单文件应用；界面文案走 i18n.js（三语运行时切换），本文件只保留业务。
 * 动态写入的中文用 setI18nText(el, zh) 记录源文本，切换语言时随源重翻。 */
import "./style.css";
import { t, initI18n, setI18nText } from "./i18n.js";

const $ = id => document.getElementById(id);

/* ═══ 部署形态：同源直连 vs 静态托管 + 远端后端 ═══
 * 默认（本机 / 服务器整站部署）不注入任何配置，全部走同源相对路径。
 * GitHub Pages 版由 public/runtime-config.js 注入：
 *   window.__AMS__ = { apiBase:"https://后端域名", assetBase:"/ai-media-studio/static/", hideSettings:true }
 * 三者的含义：
 *   apiBase      后端根地址，留空=同源
 *   assetBase    词库/示例媒体目录，Pages 上指向构建产物里的 static/
 *   hideSettings 隐藏「设置」页（公网演示不暴露工作流与地址配置） */
const AMS = window.__AMS__ || {};
const TOKEN_KEY = "ams.token";
const API_KEY = "ams.apiBase";

/* 后端地址的三层来源，优先级从高到低：
 *   1. URL 参数 ?api=https://你的后端   （分享链接用，便于“改一次，所有人打开就是已连好”）
 *   2. 浏览器里保存过一次的地址（设置页 / 连接弹窗）
 *   3. 构建期注入的 runtime-config.js（deploy-pages.ps1 -ApiBase）
 * 都没有就留空 = 同源，即传统的整站部署。 */
function pickApiBase(){
  const norm = v => String(v || "").trim().replace(/\/+$/, "");
  try {
    const q = new URLSearchParams(location.search);
    if (q.has("api")){
      const v = norm(q.get("api"));
      if (v) localStorage.setItem(API_KEY, v); else localStorage.removeItem(API_KEY);
      return v;
    }
    const saved = norm(localStorage.getItem(API_KEY));
    if (saved) return saved;
  } catch(e){ /* 隐私模式下 localStorage 不可用，退回构建期配置 */ }
  return norm(AMS.apiBase);
}
const API_BASE = pickApiBase();
const ASSET_BASE = AMS.assetBase || "/static/";
/* 大体积媒体（示例成片）可以单独指向后端，避免把几十 MB 视频塞进静态托管 */
const MEDIA_BASE = AMS.mediaBase || ASSET_BASE;
const HIDE_SETTINGS = !!AMS.hideSettings;
/* 纯静态演示（Pages 只放前端、后端没接入）：不连 WS、不探活，生成请求直接给出明确提示，
   避免公网站点刷一屏 404 与 WebSocket 重连噪音。一旦填了后端地址就不再是演示站。 */
const STATIC_DEMO = !!AMS.staticDemo && !API_BASE;
/* 跨域形态（前端在 Pages、后端在另一台机器）用 Bearer token 认证：
   第三方 Cookie 在多数浏览器默认被拦，Bearer 不依赖 Cookie。 */
const USE_TOKEN = !!API_BASE;
/* 跨域时不能带 Cookie：浏览器要求带凭据的跨域请求必须由服务端回具体 Origin，
   而默认 CORS 是 "*"，两边一冲突整个响应就被丢掉。所以跨域一律 Bearer + omit。 */
const CRED = USE_TOKEN ? "omit" : "include";
/* 页面上要露出「连接后端」入口：只有静态托管的构建才需要 */
const NEED_CONNECT = !!AMS.staticDemo;

function getToken(){
  try { return USE_TOKEN ? (localStorage.getItem(TOKEN_KEY) || "") : ""; } catch(e){ return ""; }
}
function setToken(v){
  try { if (v) localStorage.setItem(TOKEN_KEY, v); else localStorage.removeItem(TOKEN_KEY); } catch(e){}
}
/** 所有发往后端的请求统一走这里补 Bearer；同源部署仍靠 Cookie，不加头 */
function withAuthHeaders(headers){
  const h = Object.assign({}, headers || {});
  const t = getToken();
  if (t) h.Authorization = "Bearer " + t;
  return h;
}

/** 静态素材地址：本地走后端 /static，Pages 走打包出的 static/ */
function asset(p){ return ASSET_BASE + String(p).replace(/^\/+/, ""); }

/** 大体积示例媒体（视频成片）走 MEDIA_BASE，通常指回后端 */
function media(p){ return MEDIA_BASE + String(p).replace(/^\/+/, ""); }

/** 混用两种来源的地址（预置历史里既有 /static/samples 又有 /output）统一转一次 */
function mediaUrl(u){
  if (!u) return u;
  return u.startsWith("/static/") ? asset(u.slice(8)) : fixUrl(u);
}

/** 后端返回 /output、/voices、/media-fallback 这类相对路径，跨域部署要补上后端域名 */
function fixUrl(u){
  if (!API_BASE || typeof u !== "string") return u;
  return /^\/(output|voices|media-fallback|static)\//.test(u) ? API_BASE + u : u;
}
/** 递归改写响应里的资源地址，所有渲染点都不用单独处理 */
function fixDeep(o){
  if (!API_BASE || o == null) return o;
  if (typeof o === "string") return fixUrl(o);
  if (Array.isArray(o)){ for (let i = 0; i < o.length; i++) o[i] = fixDeep(o[i]); return o; }
  if (typeof o === "object"){ for (const k of Object.keys(o)) o[k] = fixDeep(o[k]); }
  return o;
}
function toast(msg, ok = true){
  const d = document.createElement("div");
  d.className = "toast" + (ok ? "" : " err");
  d.setAttribute("data-no-i18n", "");
  d.textContent = t(msg);
  $("toasts").appendChild(d);
  setTimeout(() => d.remove(), 3600);
}
async function api(url, opts = {}){
  if (STATIC_DEMO && !API_BASE){
    const e = new Error("生成功能需要后端：设置里的「后端地址」还空着，本页只能浏览示例");
    e.staticDemo = true;
    throw e;
  }
  const full = API_BASE && url.startsWith("/") ? API_BASE + url : url;
  const r = await fetch(full, Object.assign({ credentials: CRED }, opts, { headers: withAuthHeaders(opts.headers) }));
  if (r.status === 401){           // 会话过期：直接掀起登录闸门
    if (typeof openAuthGate === "function") openAuthGate("login");
    throw new Error("请先登录");
  }
  if (!r.ok){
    let detail = `HTTP ${r.status}`;
    try { detail = (await r.json()).detail || detail; } catch {}
    throw new Error(detail);
  }
  return fixDeep(await r.json());
}
function setBusy(btn, on){
  btn.disabled = on;
  const s = btn.querySelector(".spinner");
  if (s) s.hidden = !on;
}

/* ═══ 主题：亮/暗切换，默认跟随系统（图标在首屏脚本里已按 data-theme 选好）═══ */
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

/* ═══ PART 2 ═══ 主 Tab / 分段选择器 / 示例库 */


/* ── 主 Tab ── */
/* 只有管理员能进的页面：设置、账号管理 */
const ADMIN_VIEWS = ["settings", "users"];
const isAdminView = (v) => ADMIN_VIEWS.includes(v);
/* 公网演示版：只摘掉导航入口，DOM 保留（设置页内部控件绑定在别处，删掉会抛空指针） */
if (HIDE_SETTINGS){
  ADMIN_VIEWS.forEach(v => {
    document.querySelectorAll(`.tabs [data-view="${v}"]`).forEach(x => x.remove());
    const sv = $("view-" + v);
    if (sv) sv.style.display = "none";
  });
}
function activateView(view){
  if (isAdminView(view) && HIDE_SETTINGS) return;
  // 设置 / 账号管理只给管理员（登录前 CURRENT_USER 为 undefined，同样拦住）
  if (isAdminView(view) && (!CURRENT_USER || CURRENT_USER.role !== "admin")) return;
  const btn = document.querySelector(`.tabs [data-view="${view}"]`);
  if (!btn || !$("view-" + view)) return;
  document.querySelectorAll(".tabs [data-view]").forEach(x => x.setAttribute("aria-selected","false"));
  document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
  btn.setAttribute("aria-selected","true");
  $("view-" + view).classList.add("active");
}
document.querySelectorAll(".tabs [data-view]").forEach(b => {
  b.addEventListener("click", () => {
    if (isAdminView(b.dataset.view) && HIDE_SETTINGS) return;
    if (isAdminView(b.dataset.view) && (!CURRENT_USER || CURRENT_USER.role !== "admin")) return;
    document.querySelectorAll(".tabs [data-view]").forEach(x => x.setAttribute("aria-selected","false"));
    document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
    b.setAttribute("aria-selected","true");
    $("view-" + b.dataset.view).classList.add("active");
    history.replaceState(null, "", "#" + b.dataset.view);
    window.scrollTo({top:0,behavior:"smooth"});
    if (typeof taskbarSync === "function") taskbarSync();
    if (b.dataset.view === "settings"){ loadSettings(); loadWfList(); }
    if (b.dataset.view === "users") loadUsers();
  });
});
/* 支持直接用 #tts / #video / #image / #settings 打开指定页 */
if (location.hash) activateView(location.hash.slice(1));
if (typeof taskbarSync === "function") taskbarSync();

/* ── 图片页子标签（文生图 / 编辑图片）── */
document.querySelectorAll(".subtabs [data-sub]").forEach(b => {
  b.addEventListener("click", () => {
    b.closest(".subtabs").querySelectorAll("button").forEach(x => x.setAttribute("aria-selected","false"));
    b.setAttribute("aria-selected","true");
    const view = b.closest(".view");
    view.querySelectorAll(".subtab").forEach(s => s.classList.remove("active"));
    const sub = view.querySelector("#sub-" + b.dataset.sub);
    if (sub) sub.classList.add("active");
  });
});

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
let t2i_ar="1:1", t2i_res="1K", t2i_batch=1, edit_ar="auto", edit_res="1K", t2v_ar="auto", t2v_res="1K";
seg("t2i-ar", () => t2i_ar, v => t2i_ar = v);
seg("t2i-res", () => t2i_res, v => t2i_res = v);
seg("t2i-batch", () => t2i_batch, v => t2i_batch = parseInt(v,10));
seg("edit-ar", () => edit_ar, v => edit_ar = v);
seg("edit-res", () => edit_res, v => edit_res = v);
seg("t2v-ar", () => t2v_ar, v => t2v_ar = v);
seg("t2v-res", () => t2v_res, v => t2v_res = v);

/* ── 示例库（图片）── */
let exList = [], exFilter = "all", exShown = 24, exQ = "";
const EX_PAGE = 24;
const EX_CATS = [
  ["all", "全部"], ["ui", "UI 与界面"], ["poster", "海报与排版"], ["photo", "摄影与写实"],
  ["chart", "图表与信息可视化"], ["illustration", "插画与艺术"], ["ecom", "商品与电商"],
  ["app", "其他应用场景"], ["brand", "品牌与标志"], ["character", "人物与角色"],
  ["history", "历史与古风题材"], ["scene", "场景与叙事"], ["arch", "建筑与空间"], ["doc", "文档与出版物"],
];
/* prompts.json 的英文 category → EX_CATS 的 id */
const CAT_MAP = {
  "ui & interfaces": "ui", "posters & typography": "poster", "photography & realism": "photo",
  "charts & infographics": "chart", "illustration & art": "illustration",
  "e-commerce & product": "ecom", "ecommerce & product": "ecom", "product & e-commerce": "ecom",
  "other use cases": "app", "brand & logos": "brand", "brand & logo": "brand",
  "characters & people": "character", "people & characters": "character",
  "history & classical themes": "history", "scenes & storytelling": "scene",
  "architecture & spaces": "arch", "documents & publishing": "doc",
};
async function loadExamples(){
  const grid = $("ex-grid");
  if (!grid) return;
  try {
    const r = await fetch(asset("prompts.json") + "?v=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    exList = await r.json();
    /* 字段映射：prompts.json 是 {category, image}，渲染需要 {cat, img}。
       缩略图已预下载到 frontend/images/（/images/caseN.jpg → /static/images/caseN.jpg），
       404 时 onerror 回退占位 */
    exList.forEach(x => {
      x.cat = CAT_MAP[(x.category || "").toLowerCase()] || "app";
      /* 卡片角标跟筛选按钮用同一套中文分类名，别把 prompts.json 里的英文 category 直接显示出来 */
      x.catLabel = (EX_CATS.find(([id]) => id === x.cat) || ["", x.category || ""])[1];
      x.img = x.image ? asset(x.image) : (x.img || null);
      x.prompt = x.prompt || x.promptPreview || "";
    });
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
    return `<button data-cat="${id}" class="${exFilter === id ? "on" : ""}"><span class="lb">${label}</span><span class="ct">${c ? " · " + c : ""}</span></button>`;
  }).join("");
  box.querySelectorAll("button").forEach(b => b.addEventListener("click", () => { exFilter = b.dataset.cat; exShown = EX_PAGE; renderExFilter(); renderExGrid(); }));
}
/* ── 示例卡模板（图片 / 视频共用同一套样式与交互）── */
const EYE_SVG = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>`;
function exCardHtml(x, kind){
  /* 媒体加载失败（404/解码失败）→ 替换为「无预览」占位。
     占位 HTML 放 data-ph 属性里，用事件委托处理，避免内联 onerror 里嵌套引号把 innerHTML 弄碎 */
  const phData = 'data-ph=\'<div class="ph"><span>无预览</span></div>\'';
  const media = kind === "vex"
    /* 视频示例卡：封面图打底，另外挂一个静音 <video>，鼠标移上去才加载并播放（不出声），
       移开暂停回到封面；点击仍然进弹窗看完整成片 */
    ? (x.clip
        ? `${x.cover ? `<img src="${x.cover}" alt="" loading="lazy" ${phData}/>` : ""}<video class="hv" src="${x.clip}" muted loop playsinline preload="none"></video>`
        : (x.thumb ? `<img src="${x.thumb}" alt="" loading="lazy" ${phData}/>` : `<div class="ph"><span>无预览</span></div>`))
    : (x.img ? `<img src="${x.img}" alt="" loading="lazy" ${phData}/>` : `<div class="ph"><span>无预览</span></div>`);
  const tag = kind === "vex" ? x.cat : x.catLabel;
  return `
    <article class="ex-card" data-id="${x.id}">
      <div class="th">${media}
        <button class="use" data-use="${x.id}" title="查看 / 填入提示词">${EYE_SVG}</button>
      </div>
      <div class="bar">
        <span class="nm" title="${esc(x.title)}">${esc(x.title)}</span>
        <span class="meta"><span class="tag">${esc(tag)}</span><span class="idx">#${x.id}</span></span>
      </div>
    </article>`;
}
function bindExGrid(grid, kind, openDialog){
  grid.querySelectorAll(".ex-card").forEach(card => {
    card.addEventListener("click", () => openDialog(card.dataset.id));
  });
  grid.querySelectorAll("[data-use]").forEach(b => b.addEventListener("click", (e) => {
    e.stopPropagation(); openDialog(b.dataset.use);
  }));
}
/* 关键词命中：标题 / 提示词正文 / 分类 / 来源作者 / 风格场景标签，空格分隔的多词需全部命中 */
function exHit(x, q){
  const hay = [x.title, x.prompt, x.catLabel, x.category, x.sourceLabel, "#" + x.id,
    ...(Array.isArray(x.styles) ? x.styles : []), ...(Array.isArray(x.scenes) ? x.scenes : [])]
    .filter(Boolean).join(" ").toLowerCase();
  return q.split(/\s+/).every(w => hay.includes(w));
}
function renderExGrid(){
  const grid = $("ex-grid");
  const q = exQ.trim().toLowerCase();
  const all = exList.filter(x => (exFilter === "all" || x.cat === exFilter) && (!q || exHit(x, q)));
  const total = all.length;
  const shown = Math.min(exShown, total);
  const list = all.slice(0, shown);
  const cnt = $("ex-cnt");
  if (cnt) cnt.textContent = q || exFilter !== "all" ? `${total} / ${exList.length}` : exList.length;
  grid.innerHTML = (list.length ? list.map(x => exCardHtml(x, "ex")).join("") : `<div class="empty"><b>没有匹配的示例</b>换个关键词试试，或切回「全部」分类</div>`) +
    (shown < total ? `<button class="ex-more" id="ex-more" aria-label="加载更多"><span class="bar"><i style="width:${Math.round(shown / total * 100)}%"></i></span><span class="tx"><b>${shown} / ${total}</b><em>加载更多</em></span></button>` : "");
  bindExGrid(grid, "ex", openExDialog);
  const more = grid.querySelector("#ex-more");
  if (more) more.addEventListener("click", () => { exShown += EX_PAGE; renderExGrid(); });
  grid.querySelectorAll("[data-ph]").forEach(m => m.addEventListener("error", () => {
    m.outerHTML = m.dataset.ph;
  }, { once: true }));
}
/* 图片示例载入：除提示词外，还按「示例图本身」的宽高比和像素带出比例/分辨率，
   文字排版类示例（UI / 海报 / 图表 / 文档 / 品牌）改用 Qwen 2.1，其余用 Z-Image */
const AR_PRESETS = [["1:1", 1], ["2:3", 2 / 3], ["3:2", 3 / 2], ["9:16", 9 / 16], ["16:9", 16 / 9], ["21:9", 21 / 9]];
function pickAr(w, h){
  if (!(w > 0 && h > 0)) return null;
  const r = w / h;
  let best = "1:1", bd = Infinity;
  for (const [k, v] of AR_PRESETS){
    const d = Math.abs(Math.log(r / v));
    if (d < bd){ bd = d; best = k; }
  }
  return best;
}
function pickRes(w, h){
  /* 示例库里的图都是 640px 缩略图，原始分辨率已不可知，统一按 1K 出图 */
  return "1K";
}
/* 所有提示词案例统一用 Qwen 2.1 扩写（示例库里没有模型字段，默认走扩写模型） */
function applyImageExampleParams(x, size){
  const applied = [];
  if (size){
    const ar = pickAr(size.w, size.h);
    const ab = ar && document.querySelector(`#t2i-ar [data-v="${ar}"]`);
    if (ab && ab.getAttribute("aria-pressed") !== "true") ab.click();
    if (ab) applied.push("比例 " + ar);
    const res = pickRes(size.w, size.h);
    const rb = document.querySelector(`#t2i-res [data-v="${res}"]`);
    if (rb && rb.getAttribute("aria-pressed") !== "true") rb.click();
    applied.push("分辨率 " + res);
  }
  const model = "qwen2.1";
  const sel = $("t2i-model");
  if (sel && sel.value !== model) sel.value = model;
  applied.push("模型 Qwen Image 2.1");
  return applied;
}
window.useExample = function(id){
  const x = exList.find(v => String(v.id) === String(id));
  if (!x) return toast("未找到该示例", false);
  document.querySelector('.tabs [data-view="image"]').click();
  const ta = $("t2i-prompt");
  ta.value = x.prompt || x.title || "";
  ta.focus(); ta.scrollIntoView({ block: "center", behavior: "smooth" });
  if (x.img){
    const im = new Image();
    im.onload = () => {
      const applied = applyImageExampleParams(x, { w: im.naturalWidth, h: im.naturalHeight });
      toast(`已载入示例：${applied.join(" · ")}，按发送即可生成`);
    };
    im.onerror = () => { applyImageExampleParams(x, null); toast("已载入示例提示词，按发送即可生成"); };
    im.src = x.img;
  } else {
    const applied = applyImageExampleParams(x, null);
    toast(`已载入示例：${applied.join(" · ")}，按发送即可生成`);
  }
};
/* 示例详情弹窗：大图 + 原始提示词 + 填入输入框 / 复制原文 / 来源 */
let exDialog = null;
function closeExDialog(){ if (exDialog){ exDialog.remove(); exDialog = null; } }
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeExDialog(); if (typeof closeVexDialog === "function") closeVexDialog(); } });
function openExDialog(id){
  const x = exList.find(v => String(v.id) === String(id));
  if (!x) return;
  closeExDialog();
  const tags = (Array.isArray(x.styles) && x.styles.length ? x.styles : (x.cat ? [x.cat] : [])).slice(0, 6);
  const src = x.sourceUrl || x.githubUrl;
  const text = (x.prompt || x.promptPreview || "").trim();
  const d = document.createElement("div");
  d.className = "ex-dialog";
  d.innerHTML = `
    <div class="box">
      <div class="hd"><h3>${esc(x.title)}</h3><button class="x" aria-label="关闭">✕</button></div>
      <div class="bd">
        <div class="media">${x.img ? `<img src="${x.img}" alt="${esc(x.imageAlt || "")}"/>` : ""}</div>
        <div class="info">
          <div class="meta">${tags.map(t => `<span class="tag">${esc(t)}</span>`).join("")}</div>
          <div class="plab">原始提示词</div>
          ${text ? `<pre data-no-i18n>${esc(text)}</pre>` : `<p class="plab" data-i18n-src="（这条没有记录提示词）">（这条没有记录提示词）</p>`}
        </div>
      </div>
      <div class="ft">
        <button class="btn btn-pri" id="exd-fill">填入输入框</button>
        <button class="btn" id="exd-copy">复制原文</button>
        ${src ? `<a class="btn" id="exd-src" href="${esc(src)}" target="_blank" rel="noopener">来源</a>` : ""}
      </div>
    </div>`;
  d.querySelector(".x").onclick = closeExDialog;
  d.addEventListener("click", (e) => { if (e.target === d) closeExDialog(); });
  const fill = d.querySelector("#exd-fill");
  if (fill) fill.onclick = () => {
    closeExDialog();
    window.useExample(x.id);
  };
  const copy = d.querySelector("#exd-copy");
  if (copy) copy.onclick = () => {
    navigator.clipboard.writeText(text).then(() => toast("已复制原文")).catch(() => toast("复制失败", false));
  };
  document.body.appendChild(d);
  exDialog = d;
  requestAnimationFrame(() => d.classList.add("on"));
}
$("ex-toggle").addEventListener("click", () => {
  const f = $("ex-filter"), g = $("ex-grid"), s = $("ex-search-row");
  const hidden = f.hidden;
  f.hidden = !hidden; g.hidden = !hidden; if (s) s.hidden = !hidden;
});
/* 图片示例关键词搜索 */
(function bindExSearch(){
  const inp = $("ex-search"), clr = $("ex-search-clr");
  if (!inp) return;
  const sync = () => { if (clr) clr.hidden = !exQ; renderExGrid(); };
  inp.addEventListener("input", () => { exQ = inp.value; exShown = EX_PAGE; sync(); });
  inp.addEventListener("keydown", (e) => {
    if (e.key === "Escape"){ inp.value = ""; exQ = ""; sync(); inp.blur(); }
  });
  if (clr) clr.addEventListener("click", () => { inp.value = ""; exQ = ""; sync(); inp.focus(); });
})();
loadExamples();

/* ── 示例库（视频）── */
let vexList = [], vexFilter = "all", vexShown = EX_PAGE;
async function loadVideoExamples(){
  const grid = $("vex-grid");
  if (!grid) return;
  try {
    const r = await fetch(asset("video-prompts.json") + "?v=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    /* video-prompts.json 原始字段 → 示例卡字段（cat/thumb/clip/dur/prompt/title）。
       媒体文件在 frontend/ 根目录（参考图N.png / 结果N.mp4），统一 /static/ 前缀 */
    vexList = (await r.json()).map(x => ({
      id: x.id,
      cat: x.category || "文生视频",
      title: x.title,
      prompt: x.prompt,
      dur: x.duration,
      mode: x.mode,
      aspect: x.aspect,
      images: (x.images || []).map(u => asset(u)),
      thumb: (x.images && x.images[0]) ? asset(x.images[0]) : null,
      clip: x.video ? media(x.video) : null,
      /* 首帧封面：列表卡用它代替 <video>，避免只拉 metadata 时空白，也省流量 */
      cover: x.cover ? asset(x.cover) : null,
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
  const counts = {};
  vexList.forEach(x => { counts[x.cat] = (counts[x.cat] || 0) + 1; });
  const cats = [...new Set(vexList.map(x => x.cat))];
  box.innerHTML = `<button data-cat="all" class="${vexFilter === "all" ? "on" : ""}"><span class="lb">全部</span><span class="ct"> · ${vexList.length}</span></button>` +
    cats.map(c => `<button data-cat="${esc(c)}" class="${vexFilter === c ? "on" : ""}"><span class="lb">${esc(c)}</span><span class="ct"> · ${counts[c]}</span></button>`).join("");
  box.querySelectorAll("button").forEach(b => b.addEventListener("click", () => { vexFilter = b.dataset.cat; vexShown = EX_PAGE; renderVexFilter(); renderVexGrid(); }));
}
function renderVexGrid(){
  const grid = $("vex-grid");
  const all = vexList.filter(x => vexFilter === "all" || x.cat === vexFilter);
  const total = all.length;
  const shown = Math.min(vexShown, total);
  const list = all.slice(0, shown);
  grid.innerHTML = list.map(x => exCardHtml(x, "vex")).join("") +
    (shown < total ? `<button class="ex-more" id="vex-more" aria-label="加载更多"><span class="bar"><i style="width:${Math.round(shown / total * 100)}%"></i></span><span class="tx"><b>${shown} / ${total}</b><em>加载更多</em></span></button>` : "");
  bindExGrid(grid, "vex", openVexDialog);
  const more = grid.querySelector("#vex-more");
  if (more) more.addEventListener("click", () => { vexShown += EX_PAGE; renderVexGrid(); });
  /* 缩略图悬停自动播放视频，移开暂停回到封面（静音预览，别突然出声） */
  grid.querySelectorAll(".ex-card .th video").forEach(v => {
    const c = v.closest(".ex-card");
    v.muted = true; v.loop = true;
    c.addEventListener("mouseenter", () => {
      v.preload = "auto";
      if (!v.dataset.ready){ v.load(); v.dataset.ready = "1"; }
      v.muted = true;
      v.play().then(() => v.classList.add("on")).catch(() => {});
    });
    c.addEventListener("mouseleave", () => {
      v.pause(); v.currentTime = 0; v.classList.remove("on");
    });
    /* 素材缺失或解码失败：撤掉视频层，静止在封面上，不显示破图 */
    v.addEventListener("error", () => { v.remove(); }, { once: true });
  });
  grid.querySelectorAll("[data-ph]").forEach(m => m.addEventListener("error", () => {
    m.outerHTML = m.dataset.ph;
  }, { once: true }));
}
/* ── 视频示例详情弹窗（与图片示例同一套 ex-dialog 样式：左视频 + 参考图，右提示词，底部一键载入）── */
let vexDialog = null;
function closeVexDialog(){
  if (!vexDialog) return;
  vexDialog.classList.remove("on");
  const d = vexDialog; vexDialog = null;
  setTimeout(() => d.remove(), 180);
}
function openVexDialog(id){
  const x = vexList.find(v => String(v.id) === String(id));
  if (!x) return;
  closeVexDialog();
  const refs = (x.images || []).slice(0, 3).map(u => `<img src="${u}" alt="参考图" loading="lazy"/>`).join("");
  const durTag = x.dur ? `<span class="tag">${x.dur}s</span>` : "";
  const aspTag = (x.aspect && x.aspect !== "auto") ? `<span class="tag">${x.aspect}</span>` : "";
  const text = (x.prompt || x.title || "").trim();
  const d = document.createElement("div");
  d.className = "ex-dialog";
  d.innerHTML = `
    <div class="box">
      <div class="hd"><h3>${esc(x.title)}</h3><button class="x" aria-label="关闭">✕</button></div>
      <div class="bd">
        <div class="media">
          ${x.clip ? `<video src="${x.clip}"${x.cover ? ` poster="${x.cover}"` : ""} controls autoplay loop muted playsinline preload="metadata"></video>` : (x.thumb ? `<img src="${x.thumb}" alt="${esc(x.title)}"/>` : "")}
        </div>
        <div class="info">
          <div class="meta"><span class="tag">${esc(x.cat)}</span>${durTag}${aspTag}</div>
          ${refs ? `<div class="refline"><span class="rlab">参考图</span>${refs}</div>` : ""}
          <div class="plab">原始提示词</div>
          ${text ? `<pre data-no-i18n>${esc(text)}</pre>` : `<p class="plab" data-i18n-src="（这条没有记录提示词）">（这条没有记录提示词）</p>`}
        </div>
      </div>
      <div class="ft">
        <button class="btn btn-pri" id="vexd-fill">填入输入框</button>
        <button class="btn" id="vexd-copy">复制原文</button>
      </div>
    </div>`;
  d.querySelector(".x").onclick = closeVexDialog;
  d.addEventListener("click", (e) => { if (e.target === d) closeVexDialog(); });
  /* 参考图点击放大预览（叠在弹窗之上，点任意处 / Esc 关闭） */
  d.querySelectorAll(".refline img").forEach(im => {
    im.addEventListener("click", (e) => { e.stopPropagation(); openLightbox(im.src, "参考图"); });
  });
  d.querySelector("#vexd-fill").onclick = () => { useVideoExample(x.id); closeVexDialog(); };
  d.querySelector("#vexd-copy").onclick = () => {
    navigator.clipboard.writeText(text).then(() => toast("已复制原文")).catch(() => toast("复制失败", false));
  };
  document.body.appendChild(d);
  vexDialog = d;
  requestAnimationFrame(() => d.classList.add("on"));
}
/* 视频示例的比例档位（#t2v-ar 只有这几档） */
const V_AR_PRESETS = [["1:1", 1], ["9:16", 9 / 16], ["16:9", 16 / 9], ["21:9", 21 / 9]];
function pickVideoAr(w, h){
  if (!(w > 0 && h > 0)) return null;
  const r = w / h;
  let best = "16:9", bd = Infinity;
  for (const [k, v] of V_AR_PRESETS){
    const d = Math.abs(Math.log(r / v));
    if (d < bd){ bd = d; best = k; }
  }
  return best;
}
function setVideoAr(ar){
  if (!ar) return false;
  const b = document.querySelector(`#t2v-ar [data-v="${ar}"]`);
  if (!b) return false;
  if (b.getAttribute("aria-pressed") !== "true") b.click();
  return true;
}
window.useVideoExample = function(id){
  const x = vexList.find(v => String(v.id) === String(id));
  if (!x) return toast("未找到该示例", false);
  /* 切到示例对应的视频模式 */
  if (x.mode){
    const btn = document.querySelector(`.subtabs [data-vmode="${x.mode}"]`);
    if (btn) btn.click();
  }
  const ta = $("t2v-prompt");
  ta.value = x.prompt || x.title; ta.focus(); ta.scrollIntoView({ block: "center", behavior: "smooth" });
  if (x.dur) $("t2v-dur").value = Math.min(15, Math.max(4, Number(x.dur) || 8));
  /* 先按示例声明的宽高比落档；再用成片真实尺寸校正（声明值不一定准） */
  if (x.aspect && x.aspect !== "auto") setVideoAr(x.aspect);
  if (x.clip){
    const v = document.createElement("video");
    v.preload = "metadata"; v.muted = true;
    v.onloadedmetadata = () => {
      const ar = pickVideoAr(v.videoWidth, v.videoHeight);
      if (ar && setVideoAr(ar)){
        toast(`已载入示例：比例 ${ar}（按成片 ${v.videoWidth}×${v.videoHeight}）· ${x.dur || "?"}秒，按发送即可生成`);
      }
    };
    v.src = x.clip;
  }
  /* 清空旧图后填充参考图槽位（img2vid/firstlast/reference） */
  [0, 1, 2].forEach(i => clearVFile(i));
  (x.images || []).forEach((url, i) => {
    const drop = $("v-slot-" + i);
    if (!drop) return;
    const img = document.createElement("img");
    img.src = url;
    drop.appendChild(img);
    drop.classList.add("has");
    /* 示例图只有 URL，取回 Blob 塞进槽位，提交时才真的带上参考图（工具条由 setVFile 补齐） */
    fetch(url).then(r => r.blob()).then(b => {
      if (!drop.classList.contains("has")) return;
      const name = url.split("/").pop() || ("ref_" + i + ".png");
      setVFile(i, new File([b], name, { type: b.type || "image/png" }));
    }).catch(() => {});
  });
  toast("已载入示例，参考图已填充，按发送即可生成");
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
if (STATIC_DEMO){
  srv("comfy", false); srv("tts", false);
  document.querySelectorAll("#srv-comfy, #srv-tts").forEach(el => { el.title = "演示站未接入后端"; });
} else {
  checkHealth();
  setInterval(checkHealth, 30000);
}

/* ── ComfyUI 进度：纯事件驱动（无时间兜底，便于验证 progress_state 准确性）── */
let comfyWs = null, comfyWsRetry = 0;
let runPid = null;   // 本次提交的 prompt_id，用来忽略别的任务的广播

function setProg(pct, label){
  pct = Math.max(0, Math.min(100, Math.round(pct)));
  document.querySelectorAll(".tcard.now .tprog .bar i").forEach(el => el.style.width = pct + "%");
  document.querySelectorAll(".tcard.now .tprog .pct").forEach(el => el.textContent = pct + "%");
  if (label) document.querySelectorAll(".tcard.now .tprog .eta").forEach(el => setI18nText(el, label));
}
function stopProg(){ /* 无定时器，占位 */ }

/* 单次生成内的进度状态：把 workflow 里多个"各自 0→100"的节点进度，映射成一条
   只增不减的全局进度（借鉴 api_think_1.py 的 progress_ctx 分段映射思路）。
   实测证据：
   · 视频：418(SelfLiftH3Sampler) 12 步跑一遍，之后 387(VHS_VideoCombine) 又跑 1/107→107/107
   · 图片 Qwen2.1：471(LLM 提示词扩写) token 流 988→4096/4096 先冲满，再 458(KSampler) 25 步冲满
   分段：扩写/预处理 0–15%，主采样 15–90%，其余节点（视频合成/VAE 等）90–99%，100 只由完成事件写。
   "步数巨大"（>512，token 流）的首个多步节点判定为扩写段，否则首个多步节点就是主采样。 */
const PRE_SPAN = 15, SAMPLE_END = 90;
let runProg = { run: false, pre: null, node: null, sVal: 0, sMax: 0, pct: 0 };
function resetRunProg(){ runProg = { run: false, pre: null, node: null, sVal: 0, sMax: 0, pct: 0 }; }

function setProgLabel(label){
  if (!label) return;
  document.querySelectorAll(".tcard.now .tprog .eta").forEach(el => setI18nText(el, label));
}

function progPush(pct, label){
  pct = Math.max(runProg.pct, Math.min(99, pct));  // 单调递增，永不回退
  runProg.pct = pct;
  setProg(pct, label);
}

function onStepProgress(nid, v, m){
  if (!(m > 1) || nid === undefined || nid === null) return;
  const p = runProg;
  p.run = true;
  // ① 扩写/预处理段（token 流，步数极大）
  if (p.pre === nid){
    progPush(Math.min(1, v / m) * PRE_SPAN, "扩写提示词…");
    return;
  }
  if (!p.node && !p.pre && m > 512){
    p.pre = nid;
    progPush(Math.min(1, v / m) * PRE_SPAN, "扩写提示词…");
    return;
  }
  // ② 主采样段
  if (p.node === nid){
    p.sMax = Math.max(p.sMax, m);
    p.sVal = Math.max(p.sVal, v);
    progPush(PRE_SPAN + p.sVal / p.sMax * (SAMPLE_END - PRE_SPAN), `采样 ${p.sVal}/${p.sMax}`);
    return;
  }
  if (!p.node){
    if (m > 512 && p.pre){ progPush(Math.min(1, v / m) * PRE_SPAN, "扩写提示词…"); return; }
    p.node = nid;
    p.sMax = m; p.sVal = v;
    progPush(PRE_SPAN + p.sVal / p.sMax * (SAMPLE_END - PRE_SPAN), `采样 ${p.sVal}/${p.sMax}`);
    return;
  }
  // ③ 后处理段：采样跑完之后，其它节点的进度（视频合成/编码等）
  if (p.sVal >= p.sMax){
    progPush(SAMPLE_END + Math.min(1, v / m) * (99 - SAMPLE_END), "后处理中…");
  }
}

function connectComfyWs(){
  /* 跨域部署（Pages + 远端后端）时 WebSocket 必须跟着后端域名走，否则连到静态站自己 */
  const base = API_BASE
    ? API_BASE.replace(/^http/, "ws")
    : `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}`;
  const wsUrl = `${base}/ws/progress`;
  comfyWs = new WebSocket(wsUrl);
  comfyWs.onmessage = (e) => {
    try {
      /* WS 推送的 result 里也带 /output/xxx 这类相对地址，跨域部署要补后端域名 */
      const d = fixDeep(JSON.parse(e.data));
      const t = d.type, data = d.data || {};
      /* 只跟本次提交的 prompt 走：后端广播不区分任务，别的任务（或别的标签页）的
         execution_success 会把当前卡片直接顶到 100%。submitted 时锁定 prompt_id。 */
      const pid = data.prompt_id;
      if (t === "submitted"){
        if (runPid === null && pid) runPid = pid;
        return;
      }
      if (runPid && pid && pid !== runPid) return;
      if (t === "progress"){
        onStepProgress(data.node, data.value || 0, data.max || 1);
      } else if (t === "progress_state"){
        const nodes = data.nodes || {};
        // 同一个包里可能同时带扩写/采样/收尾节点：已知节点先处理，保证阶段判断正确
        const rank = (n) => n === runProg.pre ? 0 : n === runProg.node ? 1 : 2;
        const ids = Object.keys(nodes).sort((a, b) => rank(a) - rank(b));
        for (const nid of ids){
          const ns = nodes[nid] || {};
          onStepProgress(nid, ns.value || 0, ns.max || 1);
        }
      } else if (t === "executed"){
        if (runProg.sMax > 0 && runProg.sVal >= runProg.sMax){
          progPush(99, "后处理中…");
        } else if (runProg.run){
          setProgLabel(runProg.node ? "采样准备中…" : "准备采样…");
        } else {
          setProg(0, "加载模型…");
        }
      } else if (t === "execution_success"){
        setProg(100, "完成");
        resetRunProg();
      } else if (t === "execution_start"){
        resetRunProg();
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
if (!STATIC_DEMO) connectComfyWs();   // 静态演示没有后端 WS，不连也不重试

/* ── 本次任务卡：任务列表顶部那张，生成中 / 完成 / 失败 都落在这里 ── */
let aTimer = null;
function astageStop(){ if (aTimer){ clearInterval(aTimer); aTimer = null; } }

function nowTaskCard(kind, label, opts){
  opts = opts || {};
  const gridId = kind === "video" ? "v-history-body" : kind === "audio" ? "tts-history-body" : "history-body";
  const grid = $(gridId);
  resetRunProg();  // 新一轮生成：进度从 0 重新计
  runPid = null;   // 等本次任务的 submitted 事件来锁定 prompt_id
  grid.querySelector(".tcard.now")?.remove();
  grid.querySelector(".empty")?.remove();
  const dur = opts.duration ? ` · ${opts.duration}s` : "";
  const waitHint = kind === "audio" ? "通常 5~15 秒" : kind === "video" ? "视频排队中，可离开页面" : "排队中…";
  const card = document.createElement("article");
  card.className = "tcard now";
  card.innerHTML = `
    <div class="thead"><span class="mode">本次任务</span><span class="nm" data-src="${esc(label)}">${esc(label)}</span>
      <button class="del" title="关闭本次任务" aria-label="关闭">✕</button></div>
    <div class="tmeta">${new Date().toLocaleString("zh-CN", { hour12: false })}${dur}</div>
    <div class="tprog">
      <div class="bar"><i></i></div>
      <div class="row"><span class="pct">0%</span><span class="eta">${waitHint}</span></div>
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
      setI18nText(el, `已等待 ${((Date.now() - t0) / 1000).toFixed(1)}s · 通常 5~15 秒`);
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
    const prog = card.querySelector(".tprog");
    const reason = msg ? esc(msg) : '<span data-i18n-src="请查看后端日志">请查看后端日志</span>';
    if (prog) prog.outerHTML = `<div class="tfail"><span data-i18n-src="生成失败">生成失败</span>：${reason}</div>`;
    const mode = card.querySelector(".thead .mode");
    if (mode) setI18nText(mode, "失败");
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
/* 提交时把结构化参数一起记下来，供历史「载入输入框」原样还原（和示例载入同一套落档逻辑） */
lastSubmit.imageParams = null; lastSubmit.videoParams = null; lastSubmit.audioParams = null;
function onResult(d){
  if (!d || !d.url || renderedResults.has(d.url)) return;
  renderedResults.add(d.url);
  const kind = d.kind || "video";
  /* 模式以结果自带的为准：历史卡要能说清这条是文生图还是编辑图片、
     文生视频还是单图/首尾帧/全能参考，不能靠「当前选中的 tab」推断 */
  const VMODE_NAME = { text2vid: "文生视频", img2vid: "单图生视频", firstlast: "首尾帧生视频", reference: "全能参考" };
  if (kind === "video"){
    const label = VMODE_NAME[d.mode] || (VMODES[vmode] ? VMODES[vmode].label : "视频");
    const dur = d.duration || $("t2v-dur").value;
    /* 提示词优先用后端推送的那份：非本页面提交的任务（接口直调/别的标签页）也能落档 */
    const vPrompt = d.prompt || lastSubmit.video || "";
    const meta = { prompt: vPrompt, duration: Number(dur) || 0, modeLabel: "H3 · " + label,
      params: lastSubmit.videoParams || null,
      chips: [label, t2v_ar === "auto" ? (vmode === "text2vid" ? "默认 16:9" : "跟随参考") : t2v_ar, t2v_res, dur + "s"] };
    stream("v-history-body","video").add(d.url, d.filename, label, meta);
    stageDone("video");
    setBusy($("t2v-go"), false);
  } else if (kind === "image"){
    const iPrompt = d.prompt || lastSubmit.image || "";
    const im = d.mode || "文生图";
    const modelLabel = (lastSubmit.imageChips && lastSubmit.imageChips[0]) ||
      (d.model === "z-image" ? "Z-Image" : d.model ? "Qwen 2.1 扩写" : "图片");
    const meta = { prompt: iPrompt, modeLabel: im + " · " + modelLabel,
      params: lastSubmit.imageParams || null,
      chips: [im, modelLabel, d.aspect_ratio || t2i_ar, d.resolution || t2i_res] };
    stream("history-body","image").add(d.url, d.filename, im, meta);
    stageDone("image");
    setBusy($("t2i-go"), false);
  } else if (kind === "audio"){
    const localTag = (d.text && d.text === lastSubmit.audio) ? lastSubmit.audioVoice : "";
    const vtag = localTag || d.voice || "语音";
    const txt = d.text || lastSubmit.audio || "";
    const meta = { prompt: txt, modeLabel: vtag, chips: [vtag, "WAV"], kind: "audio", voice: vtag,
      params: lastSubmit.audioParams || null };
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

/* ── 结果参数还原：历史「载入输入框」按示例那套逻辑把模型/比例/分辨率/时长/模式一起落档 ── */
const RES_KEYS = ["1K", "1.5K", "2K"];
const MODE_BY_LABEL = { "文生视频": "text2vid", "单图生视频": "img2vid", "首尾帧生视频": "firstlast", "全能参考": "reference" };
/* 老记录只有人类可读 chips（"9:16"、"1K"、"10s"、"张数 2"），按文本反解成参数 */
function guessParamsFromMeta(m){
  const p = {};
  for (const raw of (m.chips || [])){
    const t = String(raw).trim();
    if (/^\d+:\d+$/.test(t)) p.ar = t;
    else if (RES_KEYS.includes(t)) p.res = t;
    else if (/^[\d.]+s$/.test(t)) p.dur = parseFloat(t);
    else if (/^张数\s*\d+$/.test(t)) p.batch = parseInt(t.replace(/\D/g, ""), 10);
    else if (t === "跟随原图" || t === "跟随参考" || t === "默认 16:9") p.ar = "auto";
    else if (/Z[-\s]?Image/i.test(t)) p.model = "z-image";
    else if (/Qwen.*编辑/.test(t)){ p.model = "qwen2.1"; p.sub = "edit"; }
    else if (/Qwen/i.test(t)) p.model = "qwen2.1";
  }
  const lab = String(m.modeLabel || "");
  const tail = (lab.includes("·") ? lab.split("·").pop() : lab).trim();
  if (MODE_BY_LABEL[tail]) p.mode = MODE_BY_LABEL[tail];
  if (!p.dur && m.duration) p.dur = Number(m.duration);
  if (!p.sub && /编辑/.test(lab)) p.sub = "edit";
  return p;
}
function tapSeg(boxId, v){
  if (v == null || v === "") return false;
  const b = document.querySelector(`#${boxId} [data-v="${v}"]`);
  if (!b) return false;
  if (b.getAttribute("aria-pressed") !== "true") b.click();
  return true;
}
/* 把参数落到当前表单，返回做了什么的文字说明（用于 toast） */
function applyResultParams(m){
  const p = Object.assign({}, guessParamsFromMeta(m), m.params || {});
  const out = [];
  if (m.kind === "video"){
    if (p.mode && VMODES[p.mode]){
      const b = document.querySelector(`.subtabs [data-vmode="${p.mode}"]`);
      if (b){ if (b.getAttribute("aria-selected") !== "true") b.click(); out.push("模式 " + VMODES[p.mode].label); }
    }
    if (p.dur){
      const d = Math.max(4, Math.min(15, Number(p.dur) || 0));
      if (d){ $("t2v-dur").value = d; out.push("时长 " + d + "s"); }
    }
    if (tapSeg("t2v-ar", p.ar)) out.push("比例 " + (p.ar === "auto" ? (p.mode === "text2vid" ? "默认 16:9" : "跟随参考") : p.ar));
    if (tapSeg("t2v-res", p.res)) out.push("分辨率 " + p.res);
    return out;
  }
  /* 图片：文生图 / 编辑图片 两个子模式分开还原 */
  const isEdit = p.sub === "edit" || /编辑/.test(String(m.modeLabel || ""));
  const sb = document.querySelector(`.subtabs [data-sub="${isEdit ? "edit" : "t2i"}"]`);
  if (sb && sb.getAttribute("aria-selected") !== "true") sb.click();
  if (isEdit){
    out.push("编辑图片");
    if (tapSeg("edit-ar", p.ar)) out.push("比例 " + (p.ar === "auto" ? "跟随原图" : p.ar));
    if (tapSeg("edit-res", p.res)) out.push("分辨率 " + p.res);
    return out;
  }
  if (p.model){
    const sel = $("t2i-model");
    if (sel && sel.value !== p.model) sel.value = p.model;
    out.push("模型 " + (p.model === "z-image" ? "Z-Image" : "Qwen Image 2.1"));
  }
  if (tapSeg("t2i-ar", p.ar)) out.push("比例 " + p.ar);
  if (tapSeg("t2i-res", p.res)) out.push("分辨率 " + p.res);
  if (p.batch && tapSeg("t2i-batch", String(p.batch))) out.push("张数 " + p.batch);
  return out;
}
/* ── 结果预览弹窗（图片/视频历史卡共用：大图 + 原始提示词 + 载入/复制）── */
function fillFromResult(url, quiet){
  const m = resultMeta[url];
  if (!m || !m.prompt) return toast("这条没有记录提示词", false);
  if (m.kind === "audio"){
    document.querySelector('.tabs [data-view="tts"]').click();
    const ta = $("tts-text");
    ta.value = m.prompt; ta.focus(); ta.scrollIntoView({ block: "center", behavior: "smooth" });
    const pr = m.params || {};
    const vname = pr.voiceName || (m.chips && m.chips[0] ? m.chips[0] : "");
    let hit = pr.voice ? voiceLib.all.find(v => v.key === pr.voice) : null;
    if (!hit && vname) hit = voiceLib.all.find(v => v.name === vname) || null;
    if (hit){
      if (ttsMode.cur !== "preset") document.querySelector('#tts-modes [data-tmode="preset"]').click();
      pickVoice(hit.key);
    } else if (pr.tmode === "clone" || vname === "语音克隆"){
      document.querySelector('#tts-modes [data-tmode="clone"]').click();
    }
    if (!quiet) toast(hit ? `已载入文字和音色「${hit.name}」，按发送即可复现` : "已载入文字，音色请重新选择或上传");
    else toast(hit ? `已载入输入框：音色「${hit.name}」` : "已载入输入框");
    return;
  }
  if (m.kind === "video"){
    document.querySelector('.tabs [data-view="video"]').click();
    const applied = applyResultParams(m);
    const ta = $("t2v-prompt");
    ta.value = m.prompt; ta.focus(); ta.scrollIntoView({ block: "center", behavior: "smooth" });
    const brief = applied.length ? applied.join(" · ") : "仅提示词";
    toast(quiet ? `已载入输入框：${brief}` : `已载入：${brief}，按发送即可复现`);
    return;
  }
  document.querySelector('.tabs [data-view="image"]').click();
  const applied = applyResultParams(m);
  const editTab = document.querySelector(".subtabs [data-sub='edit']");
  const isEdit = !!(editTab && editTab.getAttribute("aria-selected") === "true");
  const ta = $(isEdit ? "edit-prompt" : "t2i-prompt");
  ta.value = m.prompt; ta.focus(); ta.scrollIntoView({ block: "center", behavior: "smooth" });
  const brief = applied.length ? applied.join(" · ") : "仅提示词";
  toast(quiet ? `已载入输入框：${brief}` : `已载入：${brief}，按发送即可复现`);
}
function copyResultPrompt(url){
  const m = resultMeta[url];
  if (!m || !m.prompt) return toast("这条没有记录提示词", false);
  navigator.clipboard.writeText(m.prompt).then(() => toast("已复制原文")).catch(() => toast("复制失败", false));
}
/* 语音播放器（弹窗内自绘：波形 + 播放键 + 进度 + 时间） */
function audioPopHTML(){
  return `<div class="a-pop">
          <div class="a-bars">${"<span></span>".repeat(11)}</div>
          <div class="a-row">
            <button class="a-play" aria-label="播放/暂停"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></button>
            <div class="a-bar"><i></i></div>
            <span class="a-t">0:00</span>
          </div>
        </div>`;
}
function initAudioPop(pop){
  const ap = pop.querySelector(".a-pop");
  const au = pop.querySelector("audio");
  if (!ap || !au) return;
  const btn = ap.querySelector(".a-play");
  const bar = ap.querySelector(".a-bar");
  const fill = bar.querySelector("i");
  const tEl = ap.querySelector(".a-t");
  const ICO_P = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>`;
  const ICO_S = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>`;
  const fmt = (s) => {
    s = Math.max(0, Math.floor(s || 0));
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  };
  const sync = () => {
    const d = au.duration || 0;
    fill.style.width = d ? (au.currentTime / d * 100) + "%" : "0%";
    tEl.textContent = fmt(au.currentTime) + " / " + fmt(d);
  };
  au.addEventListener("loadedmetadata", sync);
  au.addEventListener("timeupdate", sync);
  au.addEventListener("play", () => { btn.innerHTML = ICO_S; ap.classList.add("playing"); });
  au.addEventListener("pause", () => { btn.innerHTML = ICO_P; ap.classList.remove("playing"); });
  au.addEventListener("ended", () => { btn.innerHTML = ICO_P; ap.classList.remove("playing"); sync(); });
  btn.onclick = () => { if (au.paused) au.play().catch(() => {}); else au.pause(); };
  bar.addEventListener("click", (e) => {
    const r = bar.getBoundingClientRect();
    if (au.duration) au.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * au.duration;
  });
  pop._aClose = () => au.pause();
  au.play().catch(() => {});
  return au;
}
/* 真实波形：把音频解码成每根柱子的峰值（按 url 缓存，第二次播放直接用） */
const peakCache = new Map();
async function audioPeaks(url, bars = 56){
  if (peakCache.has(url)) return peakCache.get(url);
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    const r = await fetch(url, { cache: "force-cache" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const buf = await r.arrayBuffer();
    const ctx = new AC();
    const audio = await ctx.decodeAudioData(buf);
    const data = audio.getChannelData(0);
    const chunk = Math.max(1, Math.floor(data.length / bars));
    const step = Math.max(1, Math.floor(chunk / 160));
    const raw = [];
    for (let i = 0; i < bars; i++){
      let v0 = 0;
      const start = i * chunk;
      for (let j = 0; j < chunk; j += step){
        const v = data[start + j] || 0;
        if (Math.abs(v) > Math.abs(v0)) v0 = v;
      }
      raw.push(v0);
    }
    const top = Math.max(...raw.map(Math.abs)) || 1;
    const out = raw.map(v => v / top);
    try { ctx.close(); } catch {}
    peakCache.set(url, out);
    return out;
  } catch { return null; }
}
/* 把带符号的峰值画成上下包络的波浪（上沿正峰、下沿负峰） */
function wavePath(pk, W = 640, H = 28){
  const n = pk.length;
  const mid = H / 2;
  const maxA = H / 2 - 1;
  const f = (v) => (Math.round(v * 100) / 100).toString();
  const top = [], bot = [];
  for (let i = 0; i < n; i++){
    const x = n > 1 ? (i / (n - 1)) * W : 0;
    const v = pk[i];
    const a = Math.abs(v) * maxA;
    if (v >= 0){ top.push([x, mid - a]); bot.push([x, mid + a * 0.55]); }
    else { top.push([x, mid - a * 0.55]); bot.push([x, mid + a]); }
  }
  /* 上下各走一条直线包络，左端从中线起闭合 */
  let d = "M 0 " + f(mid);
  top.forEach(([x, y]) => { d += " L " + f(x) + " " + f(y); });
  for (let i = bot.length - 1; i >= 0; i--){ d += " L " + f(bot[i][0]) + " " + f(bot[i][1]); }
  d += " L " + f(W) + " " + f(mid) + " Z";
  return d;
}
function waveHTML(pk){
  const d = wavePath(pk);
  return `<svg class="wv-base" viewBox="0 0 640 28" preserveAspectRatio="none"><path d="${d}"/></svg>` +
         `<svg class="wv-on" viewBox="0 0 640 28" preserveAspectRatio="none"><path d="${d}"/></svg>`;
}
function paintWave(wave, ratio){
  if (!wave) return;
  const on = wave.querySelector(".wv-on");
  if (!on) return;
  const p = Math.max(0, Math.min(1, ratio || 0));
  on.style.clipPath = `inset(0 ${(100 - p * 100).toFixed(2)}% 0 0)`;
}
function openResultPop(url){
  const m = resultMeta[url] || { url, name: url.split("/").pop(), kind: "image" };
  const isVid = m.kind === "video";
  const isAudio = m.kind === "audio";
  const pop = document.createElement("div");
  pop.className = "ex-dialog";
  const atStr = m.at ? `<span class="tag">${new Date(m.at).toLocaleString("zh-CN", { hour12: false })}</span>` : "";
  const kindLabel = { video: "视频", image: "图片", audio: "语音" }[m.kind] || "结果";
  const media = isVid
    ? `<video src="${url}" controls autoplay playsinline></video>`
    : isAudio
      ? `${audioPopHTML()}<audio src="${url}" preload="auto"></audio>`
      : `<img src="${url}" alt="${esc(m.name || '')}"/>`;
  pop.innerHTML = `
    <div class="box">
      <div class="hd"><h3>${esc(m.name || "生成结果")}</h3><button class="x" aria-label="关闭">✕</button></div>
      <div class="bd">
        <div class="media">${media}</div>
        <div class="info">
          <div class="meta"><span class="tag">${esc(kindLabel)}</span>${(m.chips || []).filter(c => c && c !== kindLabel).map(c => `<span class="tag">${esc(c)}</span>`).join("")}${atStr}</div>
          <div class="plab">原始提示词 · ORIGINAL PROMPT</div>
          ${m.prompt ? `<pre data-no-i18n>${esc(m.prompt)}</pre>` : `<p class="plab" data-i18n-src="（这条没有记录提示词）">（这条没有记录提示词）</p>`}
        </div>
      </div>
      <div class="ft">
        <button class="btn btn-pri act-fill" title="${m.prompt ? "" : "这条记录没有保存提示词"}" ${m.prompt ? "" : "disabled"}>填入输入框</button>
        <button class="btn act-copy" title="${m.prompt ? "" : "这条记录没有保存提示词"}" ${m.prompt ? "" : "disabled"}>复制原文</button>
        <button class="btn act-dl">下载</button>
      </div>
    </div>`;
  pop.addEventListener("click", e => { if (e.target === pop) closePop(); });
  pop.querySelector(".x").onclick = () => closePop();
  const onKey = e => { if (e.key === "Escape") closePop(); };
  function closePop(){ if (pop._aClose) pop._aClose(); pop.remove(); document.removeEventListener("keydown", onKey); }
  document.addEventListener("keydown", onKey);
  pop.querySelector(".act-fill").onclick = () => { fillFromResult(url); closePop(); };
  pop.querySelector(".act-copy").onclick = () => copyResultPrompt(url);
  pop.querySelector(".act-dl").onclick = () => {
    const a = document.createElement("a");
    a.href = url; a.download = m.name; a.click();
  };
  document.body.appendChild(pop);
  /* 语音弹窗：自绘播放器（波形律动 + 播放键 + 进度 + 时间） */
  initAudioPop(pop);
  requestAnimationFrame(() => pop.classList.add("on"));
}

/* ── 页面就绪 ── */
/* 注意：restoreHistory 依赖后面声明的 HIST_KEY / HIST_MAX（const 有 TDZ），
   放在这里调用会让 histLoad 抛错被 try 吞掉、历史永远恢复不出来，所以挪到文件末尾。 */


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
const HM_EYE = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"/></svg>`;
/* 媒体悬停提示：放大预览（不是播放） */
const HM_ZOOM = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6M11 8.6v4.8M8.6 11h4.8"/></svg>`;
const ICO_PLAY = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>`;
const ICO_PAUSE = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>`;
const HM_PEN = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>`;
const HM_COPY = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
const HM_DL = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0l-4-4m4 4l4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>`;
const HM_TRASH = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg>`;
function renderHistCard(grid, info){
  resultMeta[info.url] = info;
  const at = new Date(info.at).toLocaleString("zh-CN", {
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false });
  const dur = info.duration ? ` · ${info.duration}s` : "";
  const kind = info.kind;
  const mode = info.modeLabel || (kind === "video" ? "视频" : kind === "audio" ? "语音" : "图片");
  let media;
  /* 悬停快捷按钮：预览 / 载入输入框 / 复制原文（没有提示词的旧结果后两个置灰） */
  const hm = kind === "audio" ? "" : `
    <div class="hm">
      <button class="h-prev" title="放大预览" aria-label="放大预览">${HM_ZOOM}</button>
      <button class="h-fill" title="${info.prompt ? "载入输入框" : "这条记录没有保存提示词"}" aria-label="载入输入框" ${info.prompt ? "" : "disabled"}>${HM_PEN}</button>
      <button class="h-copy" title="${info.prompt ? "复制原文" : "这条记录没有保存提示词"}" aria-label="复制原文" ${info.prompt ? "" : "disabled"}>${HM_COPY}</button>
    </div>`;
  /* 视频保留原生控制条（可播放），预览走右上角的放大镜按钮 */
  if (kind === "video") media = `<video src="${info.url}" controls preload="metadata" playsinline></video>${hm}`;
  else if (kind === "audio") media = `<div class="aud">
      <button class="aud-play" aria-label="播放" title="试听">${ICO_PLAY}</button>
      <div class="aud-bar" title="拖动进度"><i></i></div>
      <div class="aud-wave" aria-hidden="true"></div>
      <span class="aud-t">0:00</span>
      <button class="aud-prev" aria-label="放大预览" title="放大预览">${HM_ZOOM}</button>
    </div><audio src="${info.url}" preload="metadata"></audio>`;
  else media = `<div class="bgl" style="background-image:url('${esc(info.url)}')"></div><img src="${info.url}" alt="${esc(info.name)}" loading="lazy"/>${hm}`;
  const card = document.createElement("article");
  card.className = "tcard" + (info.demo ? " demo" : "");
  card.innerHTML = `
    <div class="thead"><span class="nm" data-src="${esc(info.name)}">${esc(info.name)}</span>${info.demo ? `<span class="dm-tag">示例</span>` : ""}</div>
    <div class="tmeta"><span class="mode" data-src="${esc(mode)}">${esc(mode)}</span>
      <span class="tsep">·</span><span class="tdate">${at}${dur}</span></div>
    <div class="tmedia${kind === "audio" ? " audio" : ""}">${media}</div>
    <div class="tacts">
      <button class="act-fill" title="载入输入框" aria-label="载入输入框" ${info.prompt ? "" : "disabled"}>${HM_PEN}</button>
      <button class="act-dl" title="下载文件" aria-label="下载">${HM_DL}</button>
      <button class="act-del" title="删除这条记录" aria-label="删除">${HM_TRASH}</button>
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
  card.querySelector(".act-del").addEventListener("click", (e) => { e.stopPropagation(); del(); });
  /* 图片：点击放大预览 */
  const imgEl = card.querySelector("img");
  if (imgEl) imgEl.addEventListener("click", (e) => { e.stopPropagation(); openResultPop(url); });
  /* 语音卡：自绘播放条（播放/暂停 + 进度 + 时间），点空白处打开预览弹窗 */
  const audEl = card.querySelector("audio");
  if (audEl){
    const box = card.querySelector(".aud");
    const btn = card.querySelector(".aud-play");
    const bar = card.querySelector(".aud-bar");
    const fill = bar ? bar.querySelector("i") : null;
    const wave = card.querySelector(".aud-wave");
    const tEl = card.querySelector(".aud-t");
    const fmt = (s) => {
      s = Math.max(0, Math.floor(s || 0));
      return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
    };
    /* 首次播放时把音频解码成真实波形，之后按进度着色 */
    let waveAsked = false;
    const ensureWave = () => {
      if (waveAsked || !wave) return;
      waveAsked = true;
      audioPeaks(url, 110).then(pk => {
        if (!pk || !pk.length) return;
        wave.innerHTML = waveHTML(pk);
        wave.classList.add("ready");
        if (bar) bar.classList.add("has-wave");
        paintWave(wave, audEl.duration ? audEl.currentTime / audEl.duration : 0);
      });
    };
    if (btn) btn.addEventListener("click", (e) => {
      e.stopPropagation();
      ensureWave();
      if (audEl.paused) audEl.play().catch(() => {}); else audEl.pause();
    });
    audEl.addEventListener("play", () => { ensureWave(); if (btn) btn.innerHTML = ICO_PAUSE; });
    audEl.addEventListener("pause", () => { if (btn) btn.innerHTML = ICO_PLAY; });
    const syncTime = () => {
      const d = audEl.duration || 0;
      const ratio = d ? audEl.currentTime / d : 0;
      if (fill) fill.style.width = (ratio * 100) + "%";
      paintWave(wave, ratio);
      if (tEl) tEl.textContent = fmt(audEl.currentTime) + " / " + fmt(d);
    };
    audEl.addEventListener("timeupdate", syncTime);
    /* 元数据一到就写总时长，避免进度条因文字变宽而跳动 */
    audEl.addEventListener("loadedmetadata", () => {
      if (tEl && !audEl.currentTime) tEl.textContent = "0:00 / " + fmt(audEl.duration);
    });
    audEl.addEventListener("ended", () => {
      if (fill) fill.style.width = "0%";
      if (tEl) tEl.textContent = "0:00";
      if (btn) btn.innerHTML = ICO_PLAY;
    });
    if (bar) bar.style.cursor = "default";
    /* 卡片里只做试听：进度条不抢点击（要拖进度去预览弹窗），整块媒体都能点开预览 */
    if (box) box.addEventListener("click", (e) => {
      if (e.target.closest(".aud-play") || e.target.closest(".aud-prev")) return;
      e.stopPropagation(); openResultPop(url);
    });
    /* 媒体区空白（上下留白、两侧留白）也能点开预览，扩大命中面积 */
    const mediaBox = card.querySelector(".tmedia");
    if (mediaBox) mediaBox.addEventListener("click", (e) => {
      if (e.target.closest(".aud-play") || e.target.closest(".aud-prev")) return;
      e.stopPropagation(); openResultPop(url);
    });
    const prevBtn = card.querySelector(".aud-prev");
    if (prevBtn) prevBtn.addEventListener("click", (e) => {
      e.stopPropagation(); openResultPop(url);
    });
  }
  /* 悬停快捷按钮 */
  const hPrev = card.querySelector(".h-prev");
  const hFill = card.querySelector(".h-fill");
  const hCopy = card.querySelector(".h-copy");
  if (hPrev) hPrev.addEventListener("click", (e) => { e.stopPropagation(); openResultPop(url); });
  if (hFill) hFill.addEventListener("click", (e) => {
    e.stopPropagation();
    if (hFill.disabled) return toast("这条没有记录提示词", false);
    fillFromResult(url, true);
  });
  if (hCopy) hCopy.addEventListener("click", (e) => {
    e.stopPropagation();
    if (hCopy.disabled) return toast("这条没有记录提示词", false);
    copyResultPrompt(url);
  });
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
    /* 计数按 DOM 实际卡片数算，避免把演示卡（.demo）漏掉 */
    if (s){ s.n = grid.querySelectorAll(".tcard").length; s.sync(); }
  }
}
/* ── 预置历史：真机跑出来的几条结果，首次打开就落进本地历史（之后和真实结果一样增删）── */
async function seedDemoHistory(){
  try {
    const r = await fetch(asset("demo-history.json") + "?v=" + Date.now(), { cache: "no-store" });
    if (!r.ok) return;
    const list = await r.json();
    const store = histLoad();
    /* 按文件名（产出文件名唯一）匹配，避免同一条结果因 /output 与 /static/samples 路径不同而重复注入 */
    const byKey = new Map(store.map(x => [x.name || x.url, x]));
    let added = 0, patched = 0;
    for (const d of [...list].reverse()){
      const key = d.name || d.url;
      const had = byKey.get(key);
      if (had){
        /* 已有同一条结果但当时没记下提示词（例如接口直调、或旧版本记录）→ 用预置里的补上 */
        if (!had.prompt && d.prompt){ had.prompt = d.prompt; patched++; }
        if ((!had.chips || !had.chips.length) && d.chips){ had.chips = d.chips; patched++; }
        if (!had.modeLabel && d.mode) had.modeLabel = d.mode;
        continue;
      }
      const info = {
        url: mediaUrl(d.url), name: d.name, kind: d.kind, tag: d.kind === "video" ? "视频" : "图片",
        at: new Date(Date.now() - (d.agoHours || 6) * 3600 * 1000),
        modeLabel: d.mode, prompt: d.prompt || "", chips: d.chips || [],
        duration: d.duration || 0, params: null,
      };
      store.unshift(info);
      byKey.set(key, info);
      added++;
    }
    if (added || patched) histSave(store);
  } catch(e){ console.warn("预置历史加载失败", e); }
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
  lastSubmit.imageParams = { sub: "t2i", model, ar: t2i_ar, res: t2i_res, batch: t2i_batch };
  try {
    const d = await api("/api/image/text2img", { method:"POST", body: fd });
    cell.remove();
  } catch(e){
    const net = (e && e.name === "TypeError") ? "（网络错误，请刷新页面重试）" : "";
    cell.remove(); stageFailed("image", e.message); toast("提交失败：" + e.message + net, false);
  }
  setBusy(btn, false);
});

/* ── 编辑图片（多图）── */
const editFiles = [null, null, null];
document.querySelectorAll("#edit-slots .up-slot").forEach((slot, i) => {
  const drop = slot.querySelector(".drop");
  const inp = slot.querySelector("input[type=file]");
  drop.addEventListener("click", dropClickHandler(drop, inp));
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
  if (!f) return clearEditFile(i);
  editFiles[i] = f;
  const slot = document.querySelectorAll("#edit-slots .up-slot")[i];
  const drop = slot.querySelector(".drop");
  drop.classList.add("has");
  let img = drop.querySelector("img");
  if (!img){ img = document.createElement("img"); drop.appendChild(img); }
  img.src = URL.createObjectURL(f);
  const inp = slot.querySelector("input[type=file]");
  ensureDropActs(drop, () => clearEditFile(i), () => inp && inp.click());
  const cap = slot.querySelector(".cap");
  if (cap) cap.textContent = f.name.slice(0, 18);
}
function clearEditFile(i){
  editFiles[i] = null;
  const slot = document.querySelectorAll("#edit-slots .up-slot")[i];
  if (!slot) return;
  const drop = slot.querySelector(".drop");
  drop.classList.remove("has");
  drop.querySelector("img")?.remove();
  drop.querySelector(".dacts")?.remove();
  drop.querySelector(".unset")?.remove();
  const inp = slot.querySelector("input[type=file]");
  if (inp) inp.value = "";
  const cap = slot.querySelector(".cap");
  if (cap) cap.textContent = i === 0 ? "MAIN" : "REF " + i + " · 可选";
}
/* 上传框右上角工具条：预览 / 替换 / 删除（图片编辑与视频参考图共用） */
const D_ICO_EYE = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>`;
const D_ICO_SWAP = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h13m0 0l-3-3m3 3l-3 3"/><path d="M20 16H7m0 0l3 3m-3-3l3-3"/></svg>`;
const D_ICO_X = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>`;
function ensureDropActs(drop, onClear, onPick){
  let bar = drop.querySelector(".dacts");
  if (bar) return bar;
  bar = document.createElement("div");
  bar.className = "dacts";
  bar.innerHTML = `
    <button type="button" class="dprev" title="预览" aria-label="预览">${D_ICO_EYE}</button>
    <button type="button" class="dswap" title="替换成另一张图" aria-label="替换">${D_ICO_SWAP}</button>
    <button type="button" class="dunset" title="删除这张图" aria-label="删除">${D_ICO_X}</button>`;
  bar.querySelector(".dprev").addEventListener("click", (e) => {
    e.preventDefault(); e.stopPropagation();
    const img = drop.querySelector("img");
    if (img) openLightbox(img.src);
  });
  bar.querySelector(".dswap").addEventListener("click", (e) => {
    e.preventDefault(); e.stopPropagation(); onPick();
  });
  bar.querySelector(".dunset").addEventListener("click", (e) => {
    e.preventDefault(); e.stopPropagation(); onClear();
  });
  drop.appendChild(bar);
  return bar;
}
function dropClickHandler(drop, inp){
  return (e) => {
    if (e.target.closest(".dacts")) return;
    const img = drop.querySelector("img");
    if (drop.classList.contains("has") && img){ e.stopPropagation(); openLightbox(img.src); return; }
    inp.click();
  };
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
  lastSubmit.imageChips = ["Qwen 2.1 编辑", edit_ar === "auto" ? "跟随原图" : edit_ar, edit_res];
  lastSubmit.imageParams = { sub: "edit", model: "qwen2.1", ar: edit_ar, res: edit_res };
  try {
    const d = await api("/api/image/img2img", { method:"POST", body: fd });
    cell.remove();
  } catch(e){ cell.remove(); stageFailed("image", e.message); toast(e.message, false); }
  setBusy(btn, false);
});

/* ── 视频 ──（VMODES/vmode 已在 part4 定义）── */
const vFiles = [null, null, null];
/* auto 选项按模式换文案：有参考图的模式=跟随参考图，纯文生视频=默认 16:9 */
function syncArAutoLabel(){
  const b = document.querySelector('#t2v-ar [data-v="auto"]');
  if (!b) return;
  if (vmode === "text2vid"){
    b.textContent = "默认 16:9";
    b.title = "纯文生视频：沿用工作流默认的 16:9 画幅（约 1600×900）";
  } else {
    b.textContent = "跟随参考";
    b.title = "按上传的" + (vmode === "firstlast" ? "首帧" : "参考图") + "宽高比出片";
  }
}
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
    syncArAutoLabel();
    syncVSlots();
  });
});
syncArAutoLabel();
syncVSlots();
/* 三个槽位全部绑定（早前只绑初始模式对应的槽位，文生视频 0 槽位 → 视频上传框根本不响应） */
[0, 1, 2].forEach(i => {
  const drop = $("v-slot-" + i);
  const inp = $("v-file-" + i);
  if (!drop || !inp) return;
  drop.addEventListener("click", dropClickHandler(drop, inp));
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
  if (!f) return clearVFile(i);
  vFiles[i] = f;
  const drop = $("v-slot-" + i);
  drop.classList.add("has");
  let img = drop.querySelector("img");
  if (!img){ img = document.createElement("img"); drop.appendChild(img); }
  img.src = URL.createObjectURL(f);
  ensureDropActs(drop, () => clearVFile(i), () => { const el = $("v-file-" + i); if (el) el.click(); });
}
function clearVFile(i){
  vFiles[i] = null;
  const drop = $("v-slot-" + i);
  if (!drop) return;
  drop.classList.remove("has");
  drop.querySelector("img")?.remove();
  drop.querySelector(".dacts")?.remove();
  drop.querySelector(".unset")?.remove();
  const inp = $("v-file-" + i);
  if (inp) inp.value = "";
}
/* 视频模式决定要几个上传框：文生视频 0 个、单图 1、首尾帧 2、全能参考 3 */
function syncVSlots(){
  const need = new Set(VMODES[vmode].slots);
  document.querySelectorAll("#v-slots .slot").forEach(el => {
    el.classList.toggle("hide", !need.has(Number(el.dataset.slot)));
  });
}
/* 时长输入：限制 4~15 秒，越界自动纠正 */
function clampDur(){
  const el = $("t2v-dur");
  if (!el) return 8;
  let v = Math.round(Number(el.value) || 0);
  if (!v) v = 8;
  if (v < 4) v = 4;
  if (v > 15) v = 15;
  el.value = v;
  return v;
}
if ($("t2v-dur")){
  $("t2v-dur").addEventListener("change", clampDur);
  $("t2v-dur").addEventListener("blur", clampDur);
}
/* 提示词输入框：随内容长高，到上限后内部滚动 */
function autoGrowTA(el){
  if (!el) return;
  const cs = getComputedStyle(el);
  const minH = parseFloat(cs.minHeight) || 72;
  const maxH = Number(el.dataset.maxh) || 420;
  el.style.height = "auto";
  const need = el.scrollHeight;
  el.style.height = Math.max(minH, Math.min(maxH, need)) + "px";
  el.style.overflowY = need > maxH + 1 ? "auto" : "hidden";
}
/* 字数提示：图片/视频提示词不再截断，只显示字数；语音文本仍限 1200（上游接口有长度约束） */
const TA_LIMITS = { "t2i-prompt": 0, "edit-prompt": 0, "t2v-prompt": 0, "tts-text": 1200 };
Object.entries(TA_LIMITS).forEach(([id, limit]) => {
  const el = $(id);
  if (!el) return;
  el.dataset.maxh = id === "t2i-prompt" ? "360" : "300";
  if (limit) el.maxLength = limit; else el.removeAttribute("maxlength");
  const tip = document.createElement("div");
  tip.className = "charcount";
  el.insertAdjacentElement("afterend", tip);
  const upd = () => {
    if (limit && el.value.length > limit) el.value = el.value.slice(0, limit);
    const n = el.value.length;
    tip.textContent = limit ? `${n} / ${limit}` : `${n} 字`;
    tip.classList.toggle("over", !!limit && n >= limit);
  };
  el.addEventListener("input", () => { autoGrowTA(el); upd(); });
  el.addEventListener("focus", () => { autoGrowTA(el); upd(); });
  el.addEventListener("change", () => { autoGrowTA(el); upd(); });
  autoGrowTA(el);
  upd();
});
$("t2v-go").addEventListener("click", async () => {
  const prompt = $("t2v-prompt").value.trim();
  if (!prompt) return toast("请输入提示词", false);
  const fd = new FormData();
  fd.append("mode", vmode);
  fd.append("prompt", prompt);
  const durVal = clampDur();
  fd.append("duration", String(durVal));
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
  const vDur = durVal;
  lastSubmit.videoParams = { mode: vmode, ar: t2v_ar, res: t2v_res, dur: vDur };
  try {
    const d = await api("/api/video/generate", { method:"POST", body: fd });
    onResult({ kind:"video", url:d.url, filename:d.filename, duration:String(durVal) });
  } catch(e){ stageFailed("video", e.message); toast(e.message, false); }
  setBusy(btn, false);
});


/* ── 语音 ── */
const voiceLib = { all: [] };
let ttsMode = { cur: "preset" };
let curVoice = { key: "", name: "" };
/* 内置兜底列表（audio-examples.json 取不到时用，例如后端未启动又没打包静态素材） */
let aexList = [
  { name: "预置音色 · 小宝", voice: "bxf", text: "大家好，我是小宝，欢迎使用本机 AI 工坊。" },
  { name: "预置音色 · 小曹", voice: "cyj", text: "这条语音用预置音色直接生成，点载入可以复现。" },
  { name: "语音克隆 · 参考音色01", voice: "示例音色01", ref: "示例音色01.wav", refUrl: "/voices/refs/示例音色01.wav", refDur: "4.7s", text: "这条语音用上传的参考音频克隆音色生成。" },
  { name: "语音克隆 · 参考音色02", voice: "示例音色02", ref: "示例音色02.wav", refUrl: "/voices/refs/示例音色02.wav", refDur: "10.1s", text: "上传三到七秒的干净人声，模型就会照着这个音色念。" },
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
  const all = voiceLib.all;
  const list = all.filter(v => !q || v.name.toLowerCase().includes(q) || v.key.toLowerCase().includes(q)
    || (v.desc || "").toLowerCase().includes(q) || (v.group || "").includes(q));
  const cnt = $("vp-cnt");
  if (cnt) cnt.textContent = q ? `${list.length} / ${all.length}` : String(all.length);
  if (!list.length){ box.innerHTML = `<div class="vp-empty">没有匹配的音色</div>`; return; }
  /* 分区渲染：普通人物 / 主播人物 / 特殊人物（顺序以后端返回为准） */
  const groups = [];
  list.forEach(v => { if (!groups.includes(v.group || "")) groups.push(v.group || ""); });
  const card = (v) =>
    `<button class="vp-item${curVoice.key === v.key ? " on" : ""}" data-k="${esc(v.key)}" title="试听">
       ${esc(v.name)}<small>${esc(v.key)}${v.desc ? " · " + esc(v.desc) : ""}</small>
       <span class="vp-play" title="试听"><svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span>
     </button>`;
  box.innerHTML = groups.map(g => {
    const items = list.filter(v => (v.group || "") === g);
    const head = g ? `<div class="vp-group"><span>${esc(g)}</span><em>${items.length}</em></div>` : "";
    return head + items.map(card).join("");
  }).join("");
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
/* 统一试听管理器：同一时间只响一个；再点当前播放的按钮即暂停 */
const preview = { el: null, btn: null };
const ICON_PLAY = `<path d="M8 5v14l11-7z"/>`;
const ICON_PAUSE = `<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>`;
/* 只换图标、不动按钮里的其它内容：音色卡片的图标在内部 .vp-play 上，不能直接写按钮 */
function setPlayIcon(btn, playing){
  if (!btn) return;
  const ic = btn.querySelector(".vp-play") || btn;
  const old = ic.querySelector("svg");
  const w = (old && old.getAttribute("width")) || "11";
  ic.innerHTML = `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="currentColor">${playing ? ICON_PAUSE : ICON_PLAY}</svg>`;
}
function stopPreview(){
  if (preview.el){ try { preview.el.pause(); } catch {} preview.el = null; }
  if (preview.btn){
    preview.btn.classList.remove("playing", "on");
    setPlayIcon(preview.btn, false);
    preview.btn = null;
  }
}
function togglePreview(url, btn, activeCls){
  const cls = activeCls || "playing";
  /* 正在播的就是这个按钮 → 暂停 */
  if (preview.el && preview.btn === btn){
    preview.el.pause();
    preview.el = null;
    btn.classList.remove(cls);
    setPlayIcon(btn, false);
    preview.btn = null;
    return;
  }
  stopPreview();
  const a = new Audio(url);
  preview.el = a; preview.btn = btn;
  btn.classList.add(cls);
  setPlayIcon(btn, true);
  const off = () => {
    btn.classList.remove(cls);
    setPlayIcon(btn, false);
    if (preview.btn === btn){ preview.el = null; preview.btn = null; }
  };
  a.onended = off; a.onerror = off;
  a.play().catch(off);
}
function previewVoice(key, btn){
  const v = voiceLib.all.find(x => x.key === key);
  if (!v || !v.url) return;
  togglePreview(v.url, btn, "playing");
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
/* 参考音频 chip：选一次即可，再点就是替换；旁边有试听和删除 */
function setTtsRef(file){
  ttsRefFile = file || null;
  const nameEl = $("tts-ref-name");
  const playB = $("tts-ref-play");
  const clearB = $("tts-ref-clear");
  const chip = $("tts-clone-chip");
  stopPreview();
  if (!ttsRefFile){
    if (nameEl) nameEl.textContent = "选择参考音频";
    if (chip) chip.classList.remove("has");
    if (playB) playB.hidden = true;
    if (clearB) clearB.hidden = true;
    const ref = $("tts-ref");
    if (ref) ref.value = "";
    return;
  }
  if (nameEl) nameEl.textContent = ttsRefFile.name.length > 16 ? ttsRefFile.name.slice(0, 15) + "…" : ttsRefFile.name;
  if (chip) chip.classList.add("has");
  if (playB) playB.hidden = false;
  if (clearB) clearB.hidden = false;
}
(function(){
  const ref = $("tts-ref");
  const playB = $("tts-ref-play");
  const clearB = $("tts-ref-clear");
  /* label 原生关联 input，点击即弹出文件选择，无需 JS 转发 */
  if (ref) ref.addEventListener("change", () => { if (ref.files[0]) setTtsRef(ref.files[0]); });
  if (playB) playB.addEventListener("click", (e) => {
    e.preventDefault(); e.stopPropagation();
    if (!ttsRefFile) return;
    togglePreview(URL.createObjectURL(ttsRefFile), playB, "on");
  });
  if (clearB) clearB.addEventListener("click", (e) => {
    e.preventDefault(); e.stopPropagation(); setTtsRef(null);
  });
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
    if (!ttsRefFile) return toast("请先上传一段三到七秒的干净人声", false);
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
  lastSubmit.audioParams = { tmode: ttsMode.cur, voice: curVoice.key, voiceName: curVoice.name,
    emotion: $("tts-emo").value || "" };
  try {
    await api("/api/tts", { method: "POST", body: fd });
  } catch(e){ stageFailed("audio", e.message); toast(e.message, false); }
  setBusy(btn, false);
});

/* ── 音频示例 ── */
/* 示例音频走静态索引 audio-examples/audio-examples.json，与后端无关：
   后端把 /static 映射到 frontend 根，Pages 版则把该目录打进 dist/static，
   两边路径都能命中，所以预置音色与克隆示例都有可试听音频 */
async function loadAudioExamples(){
  try {
    const r = await fetch(asset("audio-examples/audio-examples.json"), { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const list = await r.json();
    if (Array.isArray(list) && list.length){
      aexList = list.map(x => {
        const url = asset("audio-examples/" + x.file);
        const isClone = x.mode === "clone";
        return {
          name: `${isClone ? "语音克隆" : "预置音色"} · ${x.voice}`,
          voice: x.voiceKey || x.voice,
          text: x.text,
          clip: url,
          ...(isClone ? { ref: x.file, refUrl: url } : {}),
        };
      });
    }
  } catch(e){ /* 索引缺失时保留内置列表 */ }
  renderAudioExamples();
}
function renderAudioExamples(){
  const grid = $("aex-grid");
  if (!grid) return;
  const cnt = $("aex-cnt");
  if (cnt) cnt.textContent = aexList.length;
  grid.innerHTML = aexList.map((x, i) => `
    <div class="aex-card" data-i="${i}" title="点开预览">
      <span class="aex-badge" title="${x.ref ? "克隆" : "预置"}">${x.ref ? "克隆" : "预置"}</span>
      <div class="bd">
        <div class="tt">${esc(x.name)}</div>
        <div class="tx">${esc(x.text)}</div>
        ${(x.refUrl || x.clip) ? `<div class="aex-ref">
          <button class="aex-play" data-play="${i}" title="试听示例音频" aria-label="试听示例音频">
            <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
          </button>
          <span class="file" title="${esc(x.ref || "示例音频")}">${esc(x.ref || "示例音频")}</span>
          <span class="dur">${esc(x.refDur || "")}</span>
        </div>` : ""}
      </div>
      <button class="use2" data-use="${i}">载入</button>
    </div>`).join("");
  /* 试听示例自带的参考音频：再点当前按钮即暂停（同一时间只响一个） */
  grid.querySelectorAll(".aex-play").forEach(b => b.addEventListener("click", (e) => {
    e.stopPropagation();
    const x = aexList[+b.dataset.play];
    const src = x && (x.clip || x.refUrl);
    if (!src) return;
    togglePreview(encodeURI(src), b, "on");
  }));
  grid.querySelectorAll(".aex-card").forEach(card => card.addEventListener("click", (e) => {
    if (e.target.closest(".aex-play") || e.target.closest(".use2")) return;
    openAudioExDialog(+card.dataset.i);
  }));
  grid.querySelectorAll(".use2").forEach(b => b.addEventListener("click", (e) => {
    e.stopPropagation();
    useAudioExample(+b.dataset.use);
  }));
}
/* 载入某个语音示例：文字 + 音色（或参考音频）一起填回输入区 */
function useAudioExample(i){
  const x = aexList[i];
  if (!x) return;
  document.querySelector('.tabs [data-view="tts"]').click();
  const ta = $("tts-text");
  ta.value = x.text; ta.focus();
  if (x.voice){
    if (x.ref){
      document.querySelector('#tts-modes [data-tmode="clone"]').click();
      if (x.refUrl) loadExampleRef(x);
      else toast("已载入文字，参考音频请重新选择");
    } else {
      document.querySelector('#tts-modes [data-tmode="preset"]').click();
      const v = voiceLib.all.find(o => o.key === x.voice);
      if (v) pickVoice(v.key);
      else toast("音色库未加载完成，请重新选择音色", false);
    }
  }
  if (!x.ref) toast("已载入文字和音色，按发送即可复现");
}
/* 语音示例预览弹窗：左侧波形播放器，右侧台词，底部一键载入 */
function openAudioExDialog(i){
  const x = aexList[i];
  if (!x) return;
  closeExDialog();
  const v = x.voice ? voiceLib.all.find(o => o.key === x.voice) : null;
  const src = x.clip ? encodeURI(x.clip) : (x.refUrl ? encodeURI(x.refUrl) : (v && v.url ? v.url : ""));
  const kind = x.ref ? "语音克隆" : "预置音色";
  const d = document.createElement("div");
  d.className = "ex-dialog";
  d.innerHTML = `
    <div class="box">
      <div class="hd"><h3>${esc(x.name)}</h3><button class="x" aria-label="关闭">✕</button></div>
      <div class="bd">
        <div class="media">${src ? `${audioPopHTML()}<audio src="${src}" preload="auto"></audio>` : `<span style="color:var(--ink-3);font-size:12.5px">这条示例没有可试听的音频</span>`}</div>
        <div class="info">
          <div class="meta">
            <span class="tag">${kind}</span>
            ${x.voice ? `<span class="tag">${esc(x.voice)}</span>` : ""}
            ${x.refDur ? `<span class="tag">参考 ${esc(x.refDur)}</span>` : ""}
            ${x.ref ? `<span class="tag">参考音频</span>` : ""}
          </div>
          <div class="plab">示例台词 · SCRIPT</div>
          <pre data-no-i18n>${esc(x.text)}</pre>
          ${x.ref ? `<div class="plab">参考音频 · REFERENCE</div>
          <div class="aex-ref" style="margin-top:6px">
            <span class="file" title="${esc(x.ref)}">${esc(x.ref)}</span>
            <span class="dur">${esc(x.refDur || "")}</span>
          </div>` : ""}
        </div>
      </div>
      <div class="ft">
        <button class="btn btn-pri" id="axd-use">载入并合成</button>
        <button class="btn" id="axd-copy">复制台词</button>
      </div>
    </div>`;
  const close = () => { if (d._aClose) d._aClose(); closeExDialog(); };
  d.querySelector(".x").onclick = close;
  d.addEventListener("click", (e) => { if (e.target === d) close(); });
  d.querySelector("#axd-use").onclick = () => { close(); useAudioExample(i); };
  d.querySelector("#axd-copy").onclick = () => {
    navigator.clipboard.writeText(x.text).then(() => toast("已复制台词")).catch(() => toast("复制失败", false));
  };
  document.body.appendChild(d);
  exDialog = d;
  initAudioPop(d);
  requestAnimationFrame(() => d.classList.add("on"));
}
/* 把示例自带的参考音频取成 File，直接填进语音克隆的上传位（和手动上传等效） */
async function loadExampleRef(x){
  try {
    const r = await fetch(encodeURI(x.refUrl), { cache: "force-cache" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const blob = await r.blob();
    setTtsRef(new File([blob], x.ref, { type: blob.type || "audio/wav" }));
    toast("已载入文字和示例参考音频，按发送即可复现");
  } catch(e){
    toast("参考音频加载失败：" + e.message, false);
  }
}
/* 先拉静态索引再渲染；索引不存在时退回上面那份内置列表 */
loadAudioExamples();

/* ── 设置 ── */
let settingsCache = null;
/* 无后端时的设置页数据来源：构建时由 scripts/gen-static-settings.py 写进 public/static/settings.json */
let _STATIC_SETTINGS = null;
async function staticSettings(){
  if (_STATIC_SETTINGS) return _STATIC_SETTINGS;
  const r = await fetch(asset("settings.json"), { cache: "no-store" });
  if (!r.ok) throw new Error("HTTP " + r.status);
  _STATIC_SETTINGS = await r.json();
  return _STATIC_SETTINGS;
}

async function loadSettings(){
  if (STATIC_DEMO && !API_BASE){                 /* 无后端：读打包好的静态配置 */
    try {
      const d = await staticSettings();
      settingsCache = d;
      $("cfg-ch").value = d.comfyui_host || "";
      $("cfg-cp").value = d.comfyui_port || "";
      $("cfg-th").value = d.tts_host || "";
      $("cfg-tp").value = d.tts_port || "";
      renderNodeMaps(d.workflows || {});
    } catch(e){ renderNodeMaps({}); }
    return;
  }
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
  const groups = [];
  let flat = 0;
  for (const [key, w] of Object.entries(wf)){
    if (!w || !w.nodes || !Object.keys(w.nodes).length) continue;
    groups.push({
      key,
      label: w.label || key,
      file: w.file || "",
      nodes: Object.entries(w.nodes).map(([param, node]) => { flat++; return { param, node: String(node) }; }),
    });
  }
  if (!groups.length){ box.innerHTML = `<div class="hint">暂无节点映射（后端配置里未设置）</div>`; box._flat = 0; return; }
  box.innerHTML = groups.map(g => `
    <div class="nmg">
      <div class="nmg-head">
        <span class="nmg-title">${esc(g.label)}</span>
        ${g.file ? `<span class="nmg-file">${esc(g.file)}</span>` : ""}
      </div>
      <div class="nmg-grid">
        <div class="nmg-h">参数</div>
        <div class="nmg-h">节点位置</div>
        ${g.nodes.map(n => `
          <div class="nmg-p">${esc(n.param)}</div>
          <input type="text" class="nm-v" data-wf="${esc(g.key)}" data-param="${esc(n.param)}" value="${esc(n.node)}" aria-label="${esc(g.label)} ${esc(n.param)}"/>
        `).join("")}
      </div>
    </div>`).join("");
  box._flat = flat;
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
  box.querySelectorAll(".nm-v").forEach(inp => {
    const wf = inp.dataset.wf, param = inp.dataset.param;
    if (!wf || !param) return;
    const v = inp.value.trim();
    (byWf[wf] = byWf[wf] || {})[param] = v;
  });
  let n = 0;
  for (const [wf, nodes] of Object.entries(byWf)){
    try {
      await api("/api/config/workflows/" + encodeURIComponent(wf), {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nodes }),
      });
      n++;
    } catch(e){ toast(`${wf}：${e.message}`, false); return; }
  }
  if (n) loadSettings();
  toast(`节点映射已保存（${n} 个 workflow）`);
});
/* 预置 workflow 的来源署名：只有 Minimax_all_enhance.json 是外部原创，
   其余几个 JSON 与 TTS 相关文件都是在开源项目基础上改的（统一在表格下方说明） */
const WF_CREDITS = {
  "Minimax_all_enhance.json": "B站UP主 yz_金鱼 原创",
};
async function loadWfList(){
  const tbody = $("wf-tbody");
  if (!tbody) return;
  if (STATIC_DEMO && !API_BASE){                 /* 无后端：用随包附带的 6 个预置文件 */
    try {
      const d = await staticSettings();
      const list = d.files || [];
      if (!list.length){ tbody.innerHTML = `<tr><td colspan="3" style="color:var(--ink-3)">没有随包附带的 workflow 文件</td></tr>`; return; }
      tbody.innerHTML = list.map(w => `<tr>
        <td>${esc(w.name)}${WF_CREDITS[w.name] ? `<span class="wf-credit">${esc(WF_CREDITS[w.name])}</span>` : ""}</td>
        <td style="color:var(--ink-3);font:11.5px/1 var(--mono)">${Math.round((w.size||0)/1024)} KB</td>
        <td style="text-align:right"><span class="hint">随包附带</span></td>
      </tr>`).join("");
    } catch(e){
      tbody.innerHTML = `<tr><td colspan="3" style="color:var(--ink-3)">静态配置读取失败：${esc(e.message)}</td></tr>`;
    }
    return;
  }
  try {
    const d = await api("/api/workflows");
    const list = d.workflows || d || [];
    if (!list.length){ tbody.innerHTML = `<tr><td colspan="3" style="color:var(--ink-3)">后端未连接，列表为空（服务启动后自动填充）</td></tr>`; return; }
    tbody.innerHTML = list.map(w => {
      const name = typeof w === "string" ? w : w.name;
      const size = (typeof w === "object" && w.size) ? Math.round(w.size / 1024) + " KB" : "";
      const credit = WF_CREDITS[name];
      return `<tr>
        <td style="font-family:var(--mono);font-size:12px">${esc(name)}${credit ? ` <span class="wf-credit">${esc(credit)}</span>` : ""}</td>
        <td style="color:var(--ink-3);font-size:12px">${esc(size)}</td>
        <td><button class="btn btn-sm btn-ghost wf-fetch" data-f="${esc(name)}">下载</button></td>
      </tr>`;
    }).join("");
    tbody.querySelectorAll(".wf-fetch").forEach(b => b.addEventListener("click", async () => {
      try {
        const r = await fetch(authUrl("/api/workflows/" + encodeURIComponent(b.dataset.f)),
                              { credentials: CRED, headers: withAuthHeaders() });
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

/* ── i18n：放在最后初始化，确保首屏 DOM 已就绪；之后新增节点由 observer 接管 ── */
initI18n();

/* ═══ 账号：登录闸门 / 角色（管理员才有设置页） ═══ */
/* var 而非 let：登录闸门之外的早期调用（如带 #settings 打开页面）会先读到 undefined，不会触发 TDZ */
var CURRENT_USER = null;
let authMode = "login";

function authUrl(p){ return (API_BASE || "") + p; }

function openAuthGate(mode){
  authMode = mode || authMode || "login";
  const w = $("authw");
  if (!w) return;
  w.hidden = false;
  document.querySelectorAll(".auth-tabs [data-amode]").forEach(b => b.classList.toggle("on", b.dataset.amode === authMode));
  $("auth-submit").textContent = authMode === "register" ? "注册并进入" : "登录";
  $("auth-hint").textContent = authMode === "register"
    ? "第一个注册的账号自动成为管理员，之后注册的都是普通用户；新账号要管理员审批后才能登录。"
    : "首次使用先点「注册」，第一个账号会自动成为管理员。";
  $("auth-pass").setAttribute("autocomplete", authMode === "register" ? "new-password" : "current-password");
  $("auth-err").hidden = true;
  setTimeout(() => { const u = $("auth-user"); if (u && !u.value) u.focus(); }, 30);
}
function closeAuthGate(){
  const w = $("authw");
  if (w) w.hidden = true;
}
function authError(msg){
  const e = $("auth-err");
  e.classList.remove("ok");
  e.textContent = msg || "";
  e.hidden = !msg;
}
/* 注册待审批这类「不是错误的状态提示」用绿色 */
function authInfo(msg){
  const e = $("auth-err");
  e.classList.add("ok");
  e.textContent = msg || "";
  e.hidden = !msg;
}

/* 设置页 / 账号管理入口的显隐：只切显隐，不删节点（内部控件绑定在别处，删了会抛空指针） */
function setAdminViewsVisible(show, settingsOnly){
  ADMIN_VIEWS.forEach(v => {
    const vis = show || (settingsOnly && v === "settings");
    document.querySelectorAll(`.tabs [data-view="${v}"]`).forEach(x => { x.style.display = vis ? "" : "none"; });
    const sv = $("view-" + v);
    if (sv) sv.style.display = vis ? "" : "none";
  });
}

/* 按角色调整界面：普通用户看不到「设置」入口，只能用图片/视频/语音 */
function applyRole(){
  // 未登录同样视为无权限：设置入口只在明确的管理员会话下出现
  const isAdmin = !!CURRENT_USER && CURRENT_USER.role === "admin";
  if (CURRENT_USER){
    $("userbox").hidden = false;
    $("user-name").textContent = CURRENT_USER.username;
    const r = $("user-role");
    r.textContent = isAdmin ? "管理员" : "用户";
    r.classList.toggle("admin", isAdmin);
  } else {
    $("userbox").hidden = true;
  }
  if (!HIDE_SETTINGS){
    /* 和本机站一样：设置 / 账号管理只给管理员，登录前两个入口都不出现 */
    setAdminViewsVisible(isAdmin);
    if (!isAdmin && (location.hash === "#settings" || location.hash === "#users")){
      document.querySelector('.tabs [data-view="image"]')?.click();
    }
  }
}

/* ═══ 纯静态托管（GitHub Pages）自带账号体系：登录注册完全不依赖后端 ═══
 * 只在「静态托管 + 没配后端地址」时启用；账号存在本浏览器，角色/审批/停用/删除同后端一致。
 * 只有生成功能需要后端。配了后端地址后自动切回后端账号体系。 */
const LOCAL_AUTH = !!AMS.staticDemo && !API_BASE;
const LU_KEY = "ams.localUsers", LS_KEY = "ams.localSession";
function luAll(){ try { return JSON.parse(localStorage.getItem(LU_KEY) || "[]"); } catch(e){ return []; } }
function luSave(list){ try { localStorage.setItem(LU_KEY, JSON.stringify(list)); } catch(e){} }
function luSalt(){ return Math.random().toString(36).slice(2,10) + Date.now().toString(36); }
async function luHash(pw, salt){
  const data = new TextEncoder().encode(salt + ":" + pw);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2,"0")).join("");
}
function luSession(){ try { return JSON.parse(localStorage.getItem(LS_KEY) || "null"); } catch(e){ return null; } }
function luSetSession(s){
  try { if (s) localStorage.setItem(LS_KEY, JSON.stringify(s)); else localStorage.removeItem(LS_KEY); } catch(e){}
}
function luPublic(u){ return { id: u.id, username: u.username, role: u.role, status: u.status, created: u.created }; }
function luCurrent(){
  const s = luSession(); if (!s) return null;
  const u = luAll().find(x => x.id === s.id);
  return u && u.status === "active" ? luPublic(u) : null;
}
async function luRegister(name, pw){
  const list = luAll();
  if (list.some(u => u.username.toLowerCase() === name.toLowerCase())) throw new Error("这个账号已经有人用了");
  const salt = luSalt(), first = list.length === 0;
  const u = {
    id: list.reduce((m, x) => Math.max(m, x.id), 0) + 1, username: name, salt,
    pw: await luHash(pw, salt), role: first ? "admin" : "user",
    status: first ? "active" : "pending", created: Math.floor(Date.now() / 1000),
  };
  list.push(u); luSave(list);
  return { user: luPublic(u), firstAdmin: first, pending: !first };
}
async function luLogin(name, pw){
  const u = luAll().find(x => x.username.toLowerCase() === name.toLowerCase());
  if (!u) throw new Error("账号或密码不对");
  if (u.status === "pending") throw new Error("账号还在等管理员审批，通过后即可登录");
  if (u.status === "rejected") throw new Error("这个账号已被停用或拒绝");
  if (await luHash(pw, u.salt) !== u.pw) throw new Error("账号或密码不对");
  luSetSession({ id: u.id, at: Date.now() });
  return luPublic(u);
}
function luUsersPayload(){
  const list = luAll().map(luPublic);
  return { users: list, pending: list.filter(u => u.status === "pending").length, mailReady: false, adminEmail: "" };
}

async function submitAuth(){
  const u = $("auth-user").value.trim();
  const p = $("auth-pass").value;
  if (u.length < 3){ authError("账号至少 3 位"); return; }
  if (p.length < 6){ authError("密码至少 6 位"); return; }
  const btn = $("auth-submit");
  btn.disabled = true; authError("");
  if (LOCAL_AUTH){                              /* 静态托管：账号体系在浏览器本地，跟后端无关 */
    try {
      if (authMode === "register"){
        const r = await luRegister(u, p);
        if (r.pending){
          $("auth-pass").value = "";
          authInfo("注册申请已提交，等管理员在「账号管理」里通过后即可登录");
          authMode = "login";
          return;
        }
        CURRENT_USER = r.user;
        closeAuthGate(); applyRole(); $("auth-pass").value = "";
        toast(`注册成功，欢迎 ${CURRENT_USER.username}`);
        if (r.firstAdmin) toast("你是第一个账号，已获得管理员权限");
        return;
      }
      CURRENT_USER = await luLogin(u, p);
      closeAuthGate(); applyRole(); $("auth-pass").value = "";
      toast(`欢迎回来，${CURRENT_USER.username}`);
    } catch(e){
      authError(e.message);
    } finally {
      btn.disabled = false;
    }
    return;
  }
  try {
    const r = await fetch(authUrl("/api/auth/" + authMode), {
      method: "POST", credentials: CRED,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: u, password: p }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.detail || ("HTTP " + r.status));

    /* 注册后要等管理员审批：不登录，只在闸门里给出明确状态 */
    if (d.pending){
      $("auth-pass").value = "";
      authInfo(`${d.message || "注册申请已提交，等待管理员审批"}${d.mailSent === false ? "。SMTP 未配置时管理员会在站内「账号管理」处理。" : ""}`);
      authMode = "login";
      return;
    }

    setToken(USE_TOKEN ? (d.token || "") : "");
    CURRENT_USER = d.user;
    closeAuthGate();
    applyRole();
    $("auth-pass").value = "";
    toast(authMode === "register" ? `注册成功，欢迎 ${CURRENT_USER.username}` : `欢迎回来，${CURRENT_USER.username}`);
    if (authMode === "register" && d.firstAdmin) toast("你是第一个账号，已获得管理员权限");
    loadVoices(); checkHealth();
  } catch(e){
    /* 登录只跟后端是否可达有关：连不上就说连不上，不再提任何地址配置 */
    const net = /Failed to fetch|NetworkError|Load failed|connection/i.test(e.message || "");
    if (!API_BASE) authError("登录失败：当前站点没有运行后端服务（这里是纯静态托管的前端）");
    else authError(net ? "登录失败：连不上后端服务" : e.message);
  } finally {
    btn.disabled = false;
  }
}

async function checkAuth(){
  if (LOCAL_AUTH){                               // 静态托管：会话在本地，永不请求后端
    CURRENT_USER = luCurrent();
    applyRole();
    if (!CURRENT_USER) openAuthGate("login");
    return;
  }
  if (STATIC_DEMO){                              // 静态站还没填后端：闸门照常弹，但先选好入口显隐
    applyRole();
    openAuthGate("login");
    return;
  }
  if (USE_TOKEN && !getToken()){                 /* 跨域且没有 token：直接开闸，别打无意义的请求 */
    applyRole();
    openAuthGate("login");
    return;
  }
  try {
    const r = await fetch(authUrl("/api/auth/me"), { credentials: CRED, headers: withAuthHeaders() });
    if (r.status === 404) return;                // 旧后端没上账号功能：保持原样
    if (r.ok){
      const d = await r.json();
      CURRENT_USER = d.user || null;
      applyRole();
      return;
    }
    if (r.status === 401) setToken("");
    applyRole();
    openAuthGate("login");
  } catch(e){ /* 后端不可达：不拦页面，健康检查那边会报红 */ }
}

/* 账号管理页（仅管理员能取到）：待审批账号在前，可直接通过或拒绝 */
let USER_FILTER = "all", USER_Q = "", USER_DATA = null;

function fmtDay(ts){
  if (!ts) return "—";
  const d = new Date(ts * 1000);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}

async function loadUsers(){
  const tbody = $("user-tbody");
  if (!tbody) return;
  if (LOCAL_AUTH){                               /* 静态托管：账号在本浏览器 */
    USER_DATA = luUsersPayload();
    renderUsers();
    return;
  }
  try {
    USER_DATA = await api("/api/auth/users");
    renderUsers();
  } catch(e){
    tbody.innerHTML = `<tr><td colspan="5" class="u-empty">加载失败：${esc(e.message)}</td></tr>`;
  }
}

function renderUsers(){
  const tbody = $("user-tbody");
  const d = USER_DATA || {};
  const all = (d.users || []).slice().sort((a, b) => {
    const w = u => u.status === "pending" ? 0 : (u.status === "rejected" ? 2 : 1);
    return w(a) - w(b) || a.id - b.id;
  });

  /* 概览数字 */
  const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
  set("st-total", all.length);
  set("st-active", all.filter(u => u.status === "active").length);
  set("st-pending", all.filter(u => u.status === "pending").length);
  set("st-admin", all.filter(u => u.role === "admin").length);

  /* 过滤 */
  const q = USER_Q.trim().toLowerCase();
  const list = all.filter(u =>
    (USER_FILTER === "all" || u.status === USER_FILTER) &&
    (!q || u.username.toLowerCase().includes(q)));

  const ST = { active: "正常", pending: "待审核", rejected: "已拒绝" };
  tbody.innerHTML = list.map(u => {
    const status = u.status || "active";
    const self = CURRENT_USER && u.id === CURRENT_USER.id;
    const admin = u.role === "admin";
    const acts = [];
    if (status === "pending" || status === "rejected")
      acts.push(`<button class="btn btn-sm btn-pri" data-uid="${u.id}" data-act="approve">通过</button>`);
    if (status === "pending")
      acts.push(`<button class="btn btn-sm" data-uid="${u.id}" data-act="reject">拒绝</button>`);
    if (status === "active" && !self)
      acts.push(`<button class="btn btn-sm" data-uid="${u.id}" data-act="reject">停用</button>`);
    if (status === "active")
      acts.push(`<button class="btn btn-sm" data-uid="${u.id}" data-act="role" data-role="${admin ? "user" : "admin"}">${admin ? "降为普通" : "设为管理员"}</button>`);
    if (!self)
      acts.push(`<button class="btn btn-sm btn-danger" data-uid="${u.id}" data-act="delete" data-name="${esc(u.username)}">删除</button>`);
    return `<tr data-status="${status}">
      <td>
        <div class="uwho">
          <span class="uav${admin ? " adm" : (status === "rejected" ? " rej" : "")}">${esc(u.username.slice(0, 2))}</span>
          <span class="uname"><b>${esc(u.username)}</b>${self ? "<i>当前登录</i>" : (u.id ? `<i>#${u.id}</i>` : "")}</span>
        </div>
      </td>
      <td><span class="upill${admin ? " adm" : ""}">${admin ? "管理员" : "普通用户"}</span></td>
      <td><span class="ust ${status === "active" ? "" : status}">${ST[status] || status}</span></td>
      <td style="color:var(--ink-3);font:11.5px/1 var(--mono)">${fmtDay(u.created)}</td>
      <td><div class="uacts">${acts.join("")}</div></td>
    </tr>`;
  }).join("") || `<tr><td colspan="5" class="u-empty">${all.length ? "没有符合筛选条件的账号" : "还没有账号"}</td></tr>`;

  const pend = all.filter(u => u.status === "pending").length;
  const hint = $("user-hint");
  if (hint){
    if (LOCAL_AUTH)
      hint.textContent = "账号保存在这个浏览器里：第一个注册的账号是管理员，其余账号由管理员审批后才能登录。配了后端地址后会自动改用后端的账号库。";
    else if (pend && !d.mailReady)
      hint.textContent = `有 ${pend} 个待审核账号。SMTP 未配置（AMS_SMTP_USER / AMS_SMTP_PASS），审批邮件没发出去，请在此页直接处理。`;
    else if (pend)
      hint.textContent = `有 ${pend} 个待审核账号，审批邮件已发到 ${d.adminEmail}，也可以在这里直接处理。`;
    else
      hint.textContent = `系统至少保留一个管理员；新注册的账号需审批后才能登录（审批通知发往 ${d.adminEmail || "管理员邮箱"}）。`;
  }

  tbody.querySelectorAll("button[data-uid]").forEach(b => b.addEventListener("click", async () => {
    const act = b.dataset.act;
    const name = b.dataset.name || "该账号";
    if (act === "delete" && !confirm(`删除账号「${name}」？它的登录会话会立刻失效，账号无法恢复。`)) return;
    if (act === "reject" && b.closest("tr").dataset.status === "active"
        && !confirm(`停用「${name}」？停用后无法登录，可在同一行点「通过」恢复。`)) return;
    b.disabled = true;
    try {
      if (LOCAL_AUTH){
        const id = Number(b.dataset.uid);
        const list = luAll();
        const me = CURRENT_USER && CURRENT_USER.id;
        const target = list.find(x => x.id === id);
        if (!target) throw new Error("账号不存在");
        if (act === "delete"){
          if (id === me) throw new Error("不能删除自己");
          if (target.role === "admin" && list.filter(x => x.role === "admin" && x.status === "active").length <= 1)
            throw new Error("系统至少保留一个管理员");
          luSave(list.filter(x => x.id !== id));
          const s = luSession();
          if (s && s.id === id) luSetSession(null);
          toast(`已删除「${name}」`);
        } else if (act === "role"){
          target.role = b.dataset.role;
          luSave(list);
          toast("角色已更新");
        } else {
          target.status = act === "approve" ? "active" : "rejected";
          luSave(list);
          toast(act === "approve" ? "已通过，对方现在可以登录" : "已拒绝/停用");
        }
        if (CURRENT_USER && id === CURRENT_USER.id) CURRENT_USER = luCurrent();
        applyRole();
        loadUsers();
        return;
      }
      if (act === "role"){
        await api(`/api/auth/users/${b.dataset.uid}/role`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: b.dataset.role }),
        });
        toast("角色已更新");
      } else if (act === "delete"){
        await api(`/api/auth/users/${b.dataset.uid}`, { method: "DELETE" });
        toast(`已删除「${name}」`);
      } else {
        await api(`/api/auth/users/${b.dataset.uid}/approve`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ approve: act === "approve" }),
        });
        toast(act === "approve" ? "已通过，对方现在可以登录" : "已拒绝/停用");
      }
      loadUsers();
    } catch(e){ toast(e.message, false); b.disabled = false; }
  }));
}

/* 搜索与状态筛选：只在本地过滤，不重新请求 */
(function initUserTools(){
  const box = $("user-search");
  if (box) box.addEventListener("input", () => { USER_Q = box.value; if (USER_DATA) renderUsers(); });
  const seg = $("user-filter");
  if (seg) seg.querySelectorAll("button[data-f]").forEach(btn => btn.addEventListener("click", () => {
    seg.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === btn));
    USER_FILTER = btn.dataset.f;
    if (USER_DATA) renderUsers();
  }));
})();

(function initAuthUI(){
  const form = $("auth-form");
  if (form) form.addEventListener("submit", (e) => { e.preventDefault(); submitAuth(); });
  document.querySelectorAll(".auth-tabs [data-amode]").forEach(b => {
    b.addEventListener("click", () => openAuthGate(b.dataset.amode));
  });
  const lo = $("logout-btn");
  if (lo) lo.addEventListener("click", async () => {
    if (LOCAL_AUTH){                              /* 静态托管：只清本地会话 */
      luSetSession(null);
      CURRENT_USER = null;
      location.reload();
      return;
    }
    try {
      await fetch(authUrl("/api/auth/logout"), { method: "POST", credentials: CRED, headers: withAuthHeaders() });
    } catch(e){}
    setToken("");
    CURRENT_USER = null;
    location.reload();
  });
  const ur = $("user-reload");
  if (ur) ur.addEventListener("click", () => loadUsers());
  initConnectUI();
  checkAuth();
})();

/* ═══ 后端地址：只有设置页「服务地址」里那一行（Pages 版才显示），没有别的入口 ═══ */
function apiUrlOf(raw){
  const v = String(raw || "").trim().replace(/\/+$/, "");
  if (!v) return "";
  if (!/^https?:\/\//i.test(v)) return "";
  return v;
}
function shareLinkWith(url){
  const u = new URL(location.href);
  u.search = "";
  u.hash = "";
  if (url) u.searchParams.set("api", url);
  return u.toString();
}
function applyApiBase(url){
  const v = apiUrlOf(url);
  try { if (v) localStorage.setItem(API_KEY, v); else localStorage.removeItem(API_KEY); } catch(e){}
  if (v && location.protocol === "https:" && /^http:/i.test(v)){
    toast("当前页面是 https，浏览器会拦截到 http 后端的请求；后端需要 https 或走隧道", false);
  }
  location.reload();
}
async function copyText(text){
  try {
    await navigator.clipboard.writeText(text);
    toast("已复制：可以发给别人，打开就是已连好的站点");
  } catch(e){
    prompt("复制这个链接：", text);
  }
}
function initConnectUI(){
  const cfgApi = $("cfg-api");
  const apiRow = $("api-row"), apiActs = $("api-acts");
  const show = NEED_CONNECT || !!API_BASE;   /* 同源整站部署不打扰 */
  if (apiRow) apiRow.hidden = !show;
  if (apiActs) apiActs.hidden = !show;
  if (cfgApi) cfgApi.value = API_BASE || "";

  const save = $("cfg-api-save");
  if (save) save.addEventListener("click", () => {
    const raw = cfgApi.value;
    if (raw.trim() && !apiUrlOf(raw)){ toast("地址要以 http:// 或 https:// 开头", false); return; }
    applyApiBase(raw);
  });
  const share = $("cfg-api-share");
  if (share) share.addEventListener("click", () => {
    const v = apiUrlOf(cfgApi.value) || API_BASE;
    if (!v){ toast("先填后端地址", false); return; }
    copyText(shareLinkWith(v));
  });
}

/* 刷新后重建历史（此时 HIST_KEY 等常量已初始化）
   先铺演示示例再恢复真实历史：真实结果走 prepend，会自然排在示例上方 */
const bootHistory = () => seedDemoHistory().catch(() => {}).finally(restoreHistory);
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bootHistory);
else bootHistory();
