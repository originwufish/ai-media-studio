/* app.js — 单文件应用；界面文案走 i18n.js（三语运行时切换），本文件只保留业务。
 * 动态写入的中文用 setI18nText(el, zh) 记录源文本，切换语言时随源重翻。 */
import "./style.css";
import { t, initI18n, setI18nText } from "./i18n.js";

const $ = id => document.getElementById(id);

function toast(msg, ok = true){
  const d = document.createElement("div");
  d.className = "toast" + (ok ? "" : " err");
  d.setAttribute("data-no-i18n", "");
  d.textContent = t(msg);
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
let t2i_ar="auto", t2i_res="1K", t2i_batch=1, edit_ar="auto", edit_res="1K", t2v_ar="auto", t2v_res="1K";
seg("t2i-ar", () => t2i_ar, v => t2i_ar = v);
seg("t2i-res", () => t2i_res, v => t2i_res = v);
seg("t2i-batch", () => t2i_batch, v => t2i_batch = parseInt(v,10));
seg("edit-ar", () => edit_ar, v => edit_ar = v);
seg("edit-res", () => edit_res, v => edit_res = v);
seg("t2v-ar", () => t2v_ar, v => t2v_ar = v);
seg("t2v-res", () => t2v_res, v => t2v_res = v);

/* ── 示例库（图片）── */
let exList = [], exFilter = "all", exShown = 24;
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
    const r = await fetch("/static/prompts.json?v=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    exList = await r.json();
    /* 字段映射：prompts.json 是 {category, image}，渲染需要 {cat, img}。
       缩略图已预下载到 frontend/images/（/images/caseN.jpg → /static/images/caseN.jpg），
       404 时 onerror 回退占位 */
    exList.forEach(x => {
      x.cat = CAT_MAP[(x.category || "").toLowerCase()] || "app";
      x.catLabel = x.category || x.catLabel || "";
      x.img = x.image ? "/static" + x.image : (x.img || null);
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
    ? (x.clip ? `<video src="${x.clip}" muted loop playsinline preload="metadata" ${phData}></video>` : (x.thumb ? `<img src="${x.thumb}" alt="" loading="lazy" ${phData}/>` : `<div class="ph"><span>无预览</span></div>`))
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
function renderExGrid(){
  const grid = $("ex-grid");
  const all = exList.filter(x => exFilter === "all" || x.cat === exFilter);
  const total = all.length;
  const shown = Math.min(exShown, total);
  const list = all.slice(0, shown);
  grid.innerHTML = list.map(x => exCardHtml(x, "ex")).join("") +
    (shown < total ? `<button class="ex-more" id="ex-more" aria-label="加载更多"><span class="bar"><i style="width:${Math.round(shown / total * 100)}%"></i></span><span class="tx"><b>${shown} / ${total}</b><em>加载更多</em></span></button>` : "");
  bindExGrid(grid, "ex", openExDialog);
  const more = grid.querySelector("#ex-more");
  if (more) more.addEventListener("click", () => { exShown += EX_PAGE; renderExGrid(); });
  grid.querySelectorAll("[data-ph]").forEach(m => m.addEventListener("error", () => {
    m.outerHTML = m.dataset.ph;
  }, { once: true }));
}
window.useExample = function(id){
  const x = exList.find(v => String(v.id) === String(id));
  if (!x) return toast("未找到该示例", false);
  const ta = $("t2i-prompt");
  ta.value = x.prompt || x.title || "";
  ta.focus(); ta.scrollIntoView({ block: "center", behavior: "smooth" });
  toast("已载入示例提示词，按发送即可生成");
}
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
    const ta = $("t2i-prompt");
    ta.value = text;
    document.querySelector('.tabs [data-view="image"]').click();
    ta.focus(); ta.scrollIntoView({ block: "center", behavior: "smooth" });
    closeExDialog();
    toast("已载入输入框，按发送即可生成");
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
  const f = $("ex-filter"), g = $("ex-grid");
  const hidden = f.hidden;
  f.hidden = !hidden; g.hidden = !hidden;
});
loadExamples();

/* ── 示例库（视频）── */
let vexList = [], vexFilter = "all", vexShown = EX_PAGE;
async function loadVideoExamples(){
  const grid = $("vex-grid");
  if (!grid) return;
  try {
    const r = await fetch("/static/video-prompts.json?v=" + Date.now(), { cache: "no-store" });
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
      images: (x.images || []).map(u => "/static/" + u),
      thumb: (x.images && x.images[0]) ? "/static/" + x.images[0] : null,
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
  /* 缩略图悬停自动播放视频，移开暂停 */
  grid.querySelectorAll(".ex-card .th video").forEach(v => {
    v.closest(".ex-card").addEventListener("mouseenter", () => v.play().catch(() => {}));
    v.closest(".ex-card").addEventListener("mouseleave", () => { v.pause(); v.currentTime = 0; });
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
          ${x.clip ? `<video src="${x.clip}" controls autoplay loop playsinline></video>` : (x.thumb ? `<img src="${x.thumb}" alt="${esc(x.title)}"/>` : "")}
          ${refs ? `<div class="refs">${refs}</div>` : ""}
        </div>
        <div class="info">
          <div class="meta"><span class="tag">${esc(x.cat)}</span>${durTag}${aspTag}</div>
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
  d.querySelector("#vexd-fill").onclick = () => { useVideoExample(x.id); closeVexDialog(); };
  d.querySelector("#vexd-copy").onclick = () => {
    navigator.clipboard.writeText(text).then(() => toast("已复制原文")).catch(() => toast("复制失败", false));
  };
  document.body.appendChild(d);
  vexDialog = d;
  requestAnimationFrame(() => d.classList.add("on"));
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
  if (x.dur) $("t2v-dur").value = x.dur;
  if (x.aspect && x.aspect !== "auto"){
    const b = document.querySelector(`#t2v-ar [data-v="${x.aspect}"]`);
    if (b) b.click();
  }
  /* 清空旧图后填充参考图槽位（img2vid/firstlast/reference） */
  [0, 1, 2].forEach(i => {
    const drop = $("v-slot-" + i);
    if (drop) drop.querySelector("img")?.remove();
  });
  let i = 0;
  for (const url of (x.images || [])){
    const drop = $("v-slot-" + i);
    if (!drop) break;
    const img = document.createElement("img");
    img.src = url;
    drop.appendChild(img);
    drop.classList.add("has");
    i++;
  }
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
checkHealth();
setInterval(checkHealth, 30000);

/* ── ComfyUI 进度：纯事件驱动（无时间兜底，便于验证 progress_state 准确性）── */
let comfyWs = null, comfyWsRetry = 0;

function setProg(pct, label){
  pct = Math.max(0, Math.min(100, Math.round(pct)));
  document.querySelectorAll(".tcard.now .tprog .bar i").forEach(el => el.style.width = pct + "%");
  document.querySelectorAll(".tcard.now .tprog .pct").forEach(el => el.textContent = pct + "%");
  if (label) document.querySelectorAll(".tcard.now .tprog .eta").forEach(el => setI18nText(el, label));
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
  pop.className = "ex-dialog";
  const atStr = m.at ? `<span class="tag">${new Date(m.at).toLocaleString("zh-CN", { hour12: false })}</span>` : "";
  const media = isVid
    ? `<video src="${url}" controls autoplay playsinline></video>`
    : isAudio
      ? `<div class="a-pop"><div class="a-pop-ico"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 12h2m3-7a11 11 0 0 1 0 14m4-17a16 16 0 0 1 0 20m4-23a21 21 0 0 1 0 26"/></svg></div><audio src="${url}" controls autoplay></audio></div>`
      : `<img src="${url}" alt="${esc(m.name || '')}"/>`;
  pop.innerHTML = `
    <div class="box">
      <div class="hd"><h3>${esc(m.name || "生成结果")}</h3><button class="x" aria-label="关闭">✕</button></div>
      <div class="bd">
        <div class="media">${media}</div>
        <div class="info">
          <div class="meta">${(m.chips || []).filter(Boolean).map(c => `<span class="tag">${esc(c)}</span>`).join("")}${atStr}</div>
          <div class="plab">原始提示词</div>
          ${m.prompt ? `<pre data-no-i18n>${esc(m.prompt)}</pre>` : `<p class="plab" data-i18n-src="（这条没有记录提示词）">（这条没有记录提示词）</p>`}
        </div>
      </div>
      <div class="ft">
        <button class="btn btn-pri act-fill" ${m.prompt ? "" : "disabled"}>填入输入框</button>
        <button class="btn act-copy" ${m.prompt ? "" : "disabled"}>复制原文</button>
        <button class="btn act-dl">下载</button>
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
  requestAnimationFrame(() => pop.classList.add("on"));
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
      <button class="act-fill" title="提示词载入输入框" ${info.prompt ? "" : "disabled"}>填入输入框</button>
      <button class="act-dl" title="下载文件">下载</button>
      <button class="act-del" title="删除这条记录">删除</button>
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
    vidEl.addEventListener("click", (e) => { e.stopPropagation(); openResultPop(url); });
  }
  const audEl = card.querySelector("audio");
  if (audEl) audEl.addEventListener("click", (e) => { e.stopPropagation(); openResultPop(url); });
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
  const slot = document.querySelectorAll("#edit-slots .up-slot")[i];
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

/* ── i18n：放在最后初始化，确保首屏 DOM 已就绪；之后新增节点由 observer 接管 ── */
initI18n();
