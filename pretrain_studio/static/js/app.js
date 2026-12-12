/* pretrain studio — front end. Plain JS, no build step (Tailwind is precompiled into css/app.css). */
"use strict";

// ───────────────────────────────────────────────────────────── helpers
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

const api = {
  async req(method, url, body, isForm) {
    const opt = { method, headers: {} };
    if (body !== undefined) {
      if (isForm) opt.body = body;
      else { opt.body = JSON.stringify(body); opt.headers["content-type"] = "application/json"; }
    }
    const r = await fetch(url, opt);
    const t = await r.text();
    let d; try { d = t ? JSON.parse(t) : null; } catch { d = t; }
    if (!r.ok) throw new Error((d && d.detail) || r.statusText || "request failed");
    return d;
  },
  get: (u) => api.req("GET", u),
  post: (u, b = {}) => api.req("POST", u, b),
  put: (u, b) => api.req("PUT", u, b),
  del: (u) => api.req("DELETE", u),
};

const fmt = {
  bytes(n) { if (n == null) return "–"; const u = ["B", "KB", "MB", "GB", "TB"]; let i = 0; n = +n; while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; } return `${n.toFixed(n >= 100 || i === 0 ? 0 : 1)} ${u[i]}`; },
  num(n) { if (n == null || isNaN(n)) return "–"; n = +n; const a = Math.abs(n); if (a >= 1e9) return (n / 1e9).toFixed(2).replace(/\.?0+$/, "") + "B"; if (a >= 1e6) return (n / 1e6).toFixed(2).replace(/\.?0+$/, "") + "M"; if (a >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K"; return a < 1 && a > 0 ? n.toPrecision(3) : String(+n.toFixed(2)); },
  dur(s) { if (s == null || isNaN(s)) return "–"; s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return h ? `${h}h ${m}m` : m ? `${m}m ${x}s` : `${x}s`; },
  ago(t) { if (!t) return "–"; const s = Date.now() / 1000 - t; if (s < 60) return "just now"; if (s < 3600) return `${Math.floor(s / 60)}m ago`; if (s < 86400) return `${Math.floor(s / 3600)}h ago`; return new Date(t * 1000).toLocaleDateString(); },
  time(t) { return t ? new Date(t * 1000).toLocaleString() : "–"; },
};

// Minimal line icons (24px grid, stroke = currentColor)
const IC = {
  home: "M3 10.5 12 3l9 7.5V21H3z M9 21v-6h6v6",
  target: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M12 12h.01",
  chat: "M4 5h16v11H8l-4 4z",
  text: "M4 6V4h16v2 M12 4v16 M8 20h8",
  tune: "M4 6h10 M18 6h2 M4 12h4 M12 12h8 M4 18h12 M20 18h0 M14 4v4 M8 10v4 M16 16v4",
  image: "M3 5h18v14H3z M3 16l5-5 4 4 3-3 6 6 M15.5 9.5h.01",
  wand: "M4 20 16 8 M14 4v3 M18 8h3 M17 4l2-2 M12.5 2.5v2 M19.5 11.5h2",
  cpu: "M7 7h10v10H7z M10 10h4v4h-4z M9 2v3 M15 2v3 M9 19v3 M15 19v3 M2 9h3 M2 15h3 M19 9h3 M19 15h3",
  db: "M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6 M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3",
  box: "M12 2 3 7v10l9 5 9-5V7z M3 7l9 5 9-5 M12 12v10",
  swap: "M7 4 3 8l4 4 M3 8h14 M17 12l4 4-4 4 M21 16H7",
  list: "M8 6h13 M8 12h13 M8 18h13 M3 6h.01 M3 12h.01 M3 18h.01",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  play: "M7 4v16l13-8z",
  stop: "M6 6h12v12H6z",
  refresh: "M21 12a9 9 0 1 1-2.6-6.4 M21 3v6h-6",
  trash: "M4 7h16 M10 11v6 M14 11v6 M6 7l1 13h10l1-13 M9 7V4h6v3",
  upload: "M12 16V4 M7 9l5-5 5 5 M4 20h16",
  plus: "M12 5v14 M5 12h14",
  copy: "M9 9h11v11H9z M5 15H4V4h11v1",
  send: "M5 12h14 M13 6l6 6-6 6",
  menu: "M4 6h16 M4 12h16 M4 18h16",
  x: "M6 6l12 12 M18 6 6 18",
  check: "M5 12l5 5L20 7",
  alert: "M12 9v4 M12 17h.01 M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
  term: "M4 17l6-5-6-5 M12 19h8",
  download: "M12 4v12 M7 11l5 5 5-5 M4 20h16",
  zap: "M13 2 4 14h7l-1 8 9-12h-7z",
  folder: "M3 6h6l2 2h10v11H3z",
  file: "M6 2h9l5 5v15H6z M14 2v6h6",
  edit: "M4 20h4L19 9l-4-4L4 16z",
  pin: "M12 17v5 M8 3h8l-1 6 3 3v2H6v-2l3-3z",
  spark: "M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z",
  layers: "M12 3 2 8l10 5 10-5z M2 13l10 5 10-5",
  chev: "M9 6l6 6-6 6",
  external: "M14 4h6v6 M20 4 10 14 M18 14v6H4V6h6",
  regen: "M3 12a9 9 0 0 1 15.5-6.2L21 8 M21 3v5h-5 M21 12a9 9 0 0 1-15.5 6.2L3 16 M3 21v-5h5",
};
const icon = (n, c = "h-4 w-4") => `<svg class="${c} shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${IC[n] || ""}"/></svg>`;

function toast(msg, kind = "info", ms = 3800) {
  const el = document.createElement("div");
  el.className = "pointer-events-auto fade-in flex max-w-sm items-start gap-2.5 rounded-xl border px-4 py-3 text-sm shadow-2xl " +
    (kind === "error" ? "border-white bg-black text-white" : "border-line bg-panel2 text-fg");
  el.innerHTML = `${icon(kind === "error" ? "alert" : "check", "h-4 w-4 mt-0.5")}<div class="min-w-0 break-words">${esc(msg)}</div>`;
  $("#toasts").appendChild(el);
  setTimeout(() => { el.style.opacity = "0"; el.style.transition = "opacity .3s"; setTimeout(() => el.remove(), 300); }, ms);
}

function modal(html, { wide = false, onClose } = {}) {
  const root = $("#modal-root");
  const wrap = document.createElement("div");
  wrap.className = "fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm fade-in";
  wrap.innerHTML = `<div class="card max-h-[88vh] w-full ${wide ? "max-w-4xl" : "max-w-lg"} overflow-hidden flex flex-col shadow-2xl">${html}</div>`;
  const close = () => { wrap.remove(); onClose && onClose(); };
  wrap.addEventListener("mousedown", (e) => { if (e.target === wrap) close(); });
  wrap.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) close(); });
  root.appendChild(wrap);
  return { el: wrap, close };
}

function confirmBox(title, text, okLabel = "Confirm") {
  return new Promise((res) => {
    const m = modal(`<div class="p-5"><div class="h2">${esc(title)}</div><p class="sub mt-2">${esc(text)}</p></div>
      <div class="flex justify-end gap-2 border-t border-line p-3"><button class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" id="ok">${esc(okLabel)}</button></div>`,
      { onClose: () => res(false) });
    $("#ok", m.el).onclick = () => { res(true); m.el.remove(); };
  });
}

function copyText(t) { navigator.clipboard?.writeText(t).then(() => toast("Copied")); }

// ───────────────────────────────────────────────────────────── global state
const S = { info: null, stats: null, jobs: [], models: null, prefill: null, lastGpu: undefined };
let cleanup = null;

const NAV = [
  { h: "Workspace" },
  { r: "", t: "Overview", i: "home" },
  { r: "mission", t: "Mission", i: "target", sub: "guided" },
  { r: "chat", t: "Chat", i: "chat" },
  { h: "Train" },
  { r: "train/text", t: "Text from scratch", i: "text" },
  { r: "train/finetune", t: "Fine-tune text", i: "tune" },
  { r: "train/image", t: "Text-to-image", i: "image" },
  { r: "train/sd", t: "Fine-tune Diffusion", i: "wand" },
  { h: "Tools" },
  { r: "gpu", t: "GPU lab", i: "cpu" },
  { r: "data", t: "Data", i: "db" },
  { r: "models", t: "Models", i: "box" },
  { r: "tools", t: "Convert & export", i: "swap" },
  { r: "jobs", t: "Jobs", i: "list" },
  { r: "settings", t: "Settings", i: "gear" },
];

function renderNav() {
  const cur = location.hash.slice(2).split("?")[0];
  const running = S.jobs.filter((j) => j.status === "running").length;
  $("#nav").innerHTML = NAV.map((n) => n.h ? `<div class="navhead">${n.h}</div>` :
    `<a href="#/${n.r}" class="navlink ${(cur === n.r || (n.r && cur.startsWith(n.r + "/") && n.r !== "train")) ? "active" : ""}">
      ${icon(n.i)}<span class="flex-1">${n.t}</span>
      ${n.r === "jobs" && running ? `<span class="flex items-center gap-1.5 font-mono text-[10px] text-white"><span class="dot-live"></span>${running}</span>` : ""}
      ${n.sub ? `<span class="badge !text-[9px] !px-1">${n.sub}</span>` : ""}
    </a>`).join("");
}

function bar(frac) { return `<div class="h-1 w-full overflow-hidden rounded-full bg-raise"><div class="h-full rounded-full bg-white transition-all" style="width:${Math.min(100, Math.max(0, frac * 100)).toFixed(1)}%"></div></div>`; }

function renderStats() {
  const s = S.stats || {}, g = s.gpu;
  const gpuName = S.info?.gpu?.name || (S.info ? "CPU only" : "…");
  $("#side-stats").innerHTML = `
    <div class="mb-2 flex items-center justify-between"><span class="truncate text-fg">${esc(gpuName)}</span>${g ? `<span class="font-mono">${g.temp ?? "–"}°C</span>` : ""}</div>
    ${g ? `<div class="mb-1 flex justify-between"><span>GPU</span><span class="font-mono">${g.util}%</span></div>${bar(g.util / 100)}
    <div class="mb-1 mt-2 flex justify-between"><span>VRAM</span><span class="font-mono">${fmt.bytes(g.mem_used)} / ${fmt.bytes(g.mem_total)}</span></div>${bar(g.mem_used / g.mem_total)}` : ""}
    ${s.ram_total ? `<div class="mb-1 mt-2 flex justify-between"><span>RAM</span><span class="font-mono">${fmt.bytes(s.ram_used)} / ${fmt.bytes(s.ram_total)}</span></div>${bar(s.ram_used / s.ram_total)}` : ""}
    <div class="mt-3 flex items-center justify-between text-dim"><span>pretrain ${esc(S.info?.pretrain || "?")}</span><span>torch ${esc((S.info?.torch || "?").split("+")[0])}</span></div>`;
  const running = S.jobs.filter((j) => j.status === "running");
  $("#top-stats").innerHTML = (running.length ? `<a href="#/jobs/${running[0].id}" class="badge !border-white/30 !text-white hover:!bg-raise"><span class="dot-live"></span>${esc(running[0].title)}${running.length > 1 ? ` +${running.length - 1}` : ""}</a>` : "") +
    (s.chat_loaded ? `<a href="#/chat" class="badge hover:!text-white">${icon("chat", "h-3 w-3")} model loaded</a>` : "") +
    (g ? `<span class="badge">GPU ${g.util}% · ${fmt.bytes(g.mem_used)}</span>` : "");
}

async function poll() {
  for (;;) {
    try {
      const [st, jobs] = await Promise.all([api.get("/api/stats"), api.get("/api/jobs")]);
      S.stats = st; S.jobs = jobs; renderStats(); renderNav();
    } catch { /* server restarting */ }
    await sleep(3000);
  }
}

// ───────────────────────────────────────────────────────────── router
const ROUTES = [
  [/^$/, pageOverview, "Overview"],
  [/^mission$/, pageMission, "Mission"],
  [/^chat(?:\/([\w-]+))?$/, pageChat, "Chat"],
  [/^train\/(text|finetune|image|sd)$/, pageTrain, "Train"],
  [/^gpu$/, pageGpu, "GPU lab"],
  [/^data$/, pageData, "Data"],
  [/^models$/, pageModels, "Models"],
  [/^tools$/, pageTools, "Convert & export"],
  [/^jobs$/, pageJobs, "Jobs"],
  [/^jobs\/([\w-]+)$/, pageJob, "Job"],
  [/^settings$/, pageSettings, "Settings"],
];

function go(path, prefill) { if (prefill) S.prefill = prefill; location.hash = "#/" + path; }

async function route() {
  if (cleanup) { try { cleanup(); } catch {} cleanup = null; }
  const path = location.hash.replace(/^#\/?/, "").split("?")[0];
  const view = $("#view");
  closeSidebar();
  renderNav();
  for (const [re, fn, title] of ROUTES) {
    const m = path.match(re);
    if (m) {
      $("#crumbs").innerHTML = `<span class="text-dim">pretrain studio</span> <span class="mx-1.5 text-dim">/</span> <span class="text-fg">${esc(title)}</span>`;
      view.scrollTop = 0;
      view.innerHTML = `<div class="p-8 text-sm text-dim">Loading…</div>`;
      try { cleanup = (await fn(view, ...m.slice(1))) || null; }
      catch (e) { view.innerHTML = `<div class="p-8"><div class="card card-pad"><div class="h2">Something went wrong</div><p class="sub mt-2 font-mono">${esc(e.message)}</p></div></div>`; }
      return;
    }
  }
  view.innerHTML = `<div class="p-8 sub">Not found.</div>`;
}

function closeSidebar() { $("#sidebar").classList.add("-translate-x-full"); $("#backdrop").classList.add("hidden"); }

const page = (title, sub, actions = "", body = "", max = "max-w-6xl") => `
  <div class="mx-auto ${max} px-5 py-8 sm:px-8 fade-in">
    <div class="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div><h1 class="h1">${title}</h1>${sub ? `<p class="sub mt-1.5 max-w-2xl">${sub}</p>` : ""}</div>
      <div class="flex flex-wrap gap-2">${actions}</div>
    </div>${body}
  </div>`;

function statusBadge(st) {
  const map = {
    running: `<span class="badge !border-white/40 !text-white"><span class="dot-live"></span>running</span>`,
    queued: `<span class="badge">queued</span>`,
    done: `<span class="badge !text-white">${icon("check", "h-3 w-3")}done</span>`,
    failed: `<span class="badge !border-white !bg-white !text-black">${icon("x", "h-3 w-3")}failed</span>`,
    stopped: `<span class="badge">${icon("stop", "h-3 w-3")}stopped</span>`,
    interrupted: `<span class="badge">interrupted</span>`,
    detached: `<span class="badge !text-white"><span class="dot-live"></span>detached</span>`,
  };
  return map[st] || `<span class="badge">${esc(st)}</span>`;
}

// ───────────────────────────────────────────────────────────── overview
async function pageOverview(v) {
  const [info, models] = await Promise.all([api.get("/api/info"), api.get("/api/models")]);
  S.info = info;
  const g = info.gpu;
  const recent = S.jobs.slice(0, 6);
  const feats = [
    ["text", "Text model from scratch", "Llama-style transformer, BPE tokenizer, any size from a preset or a parameter count.", "train/text"],
    ["tune", "Fine-tune a text model", "Full, LoRA or QLoRA on any Hugging Face causal LM, with chat data.", "train/finetune"],
    ["image", "Text-to-image", "Conditional diffusion in pixel or latent space, trained from your captions.", "train/image"],
    ["wand", "Fine-tune Diffusion", "LoRA or full fine-tuning of Stable Diffusion on your own style.", "train/sd"],
    ["chat", "Chat with models", "Talk to anything you trained, or any Hub model, with streaming replies.", "chat"],
    ["cpu", "GPU lab", "Measure TFLOPS and bandwidth and see which model sizes your GPU can train.", "gpu"],
  ];
  v.innerHTML = `<div class="grid-bg">` + page("Overview", "Everything the pretrain library can do, from one place. Start a guided Mission, or jump straight into a recipe.",
    `<a href="#/mission" class="btn btn-primary">${icon("target")}Start a mission</a><a href="#/chat" class="btn btn-ghost">${icon("chat")}Open chat</a>`,
    `<div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <div class="tile"><div class="tile-k">GPU</div><div class="tile-v truncate !text-base">${esc(g?.name || "none (CPU)")}</div></div>
      <div class="tile"><div class="tile-k">VRAM</div><div class="tile-v">${g?.vram ? fmt.bytes(g.vram) : "–"}</div></div>
      <div class="tile"><div class="tile-k">RAM</div><div class="tile-v">${fmt.bytes(info.ram)}</div></div>
      <div class="tile"><div class="tile-k">Disk free</div><div class="tile-v">${fmt.bytes(info.disk_free)}</div></div>
    </div>
    ${!info.pretrain ? `<div class="card card-pad mt-4 !border-white">${icon("alert")} <b>pretrain is not installed</b> in this Python: <code class="kbd">pip install "pretrain[all]"</code></div>` : ""}
    ${g && g.cc && g.cc.startsWith("6.") ? `<div class="card card-pad mt-4 flex gap-3 text-sm"><span class="mt-0.5">${icon("alert")}</span><div><b class="text-white">Pascal GPU detected (${esc(g.name)}).</b> <span class="text-muted">No bf16 or tensor cores: pretrain studio uses fp16 with loss scaling. Keep torch 2.14.0 from the cu126 index; newer torch builds dropped these cards.</span></div></div>` : ""}
    <div class="mt-8 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
      ${feats.map(([i, t, d, r]) => `<a href="#/${r}" class="card card-pad group transition hover:border-line2 hover:bg-panel2">
        <div class="icon-box">${icon(i)}</div><div class="mt-4 font-semibold text-white">${t}</div><p class="mt-1.5 text-sm leading-relaxed text-muted">${d}</p>
        <div class="mt-3 flex items-center gap-1 text-xs text-dim group-hover:text-white">Open ${icon("chev", "h-3 w-3")}</div></a>`).join("")}
    </div>
    <div class="mt-8 grid gap-4 lg:grid-cols-5">
      <div class="card lg:col-span-3"><div class="flex items-center justify-between border-b border-line px-5 py-3"><div class="h2">Recent jobs</div><a href="#/jobs" class="text-xs text-muted hover:text-white">All jobs</a></div>
        ${recent.length ? `<div class="divide-y divide-line">${recent.map((j) => `<a href="#/jobs/${j.id}" class="flex items-center gap-3 px-5 py-3 hover:bg-white/[0.02]">
          <div class="min-w-0 flex-1"><div class="truncate text-sm text-fg">${esc(j.title)}</div><div class="truncate font-mono text-[11px] text-dim">${esc(j.cmd)}</div></div>
          ${statusBadge(j.status)}<span class="w-16 text-right text-[11px] text-dim">${fmt.ago(j.created)}</span></a>`).join("")}</div>`
          : `<div class="px-5 py-10 text-center text-sm text-dim">No jobs yet. Run a GPU test or a smoke test to get going.</div>`}
      </div>
      <div class="card lg:col-span-2"><div class="flex items-center justify-between border-b border-line px-5 py-3"><div class="h2">Your models</div><a href="#/models" class="text-xs text-muted hover:text-white">All models</a></div>
        ${models.local.length ? `<div class="divide-y divide-line">${models.local.filter((m) => !m.checkpoint).slice(0, 6).map((m) => `<div class="flex items-center gap-3 px-5 py-3">
          <div class="min-w-0 flex-1"><div class="truncate font-mono text-xs text-fg">${esc(m.rel)}</div><div class="text-[11px] text-dim">${esc(m.label)} · ${fmt.bytes(m.size)}</div></div>
          <button class="btn btn-ghost btn-sm" data-chat="${esc(m.path)}">${icon(m.modality === "image" ? "image" : "chat", "h-3.5 w-3.5")}Try</button></div>`).join("")}</div>`
          : `<div class="px-5 py-10 text-center text-sm text-dim">Models you train show up here.</div>`}
      </div>
    </div>`) + `</div>`;
  $$("[data-chat]", v).forEach((b) => b.onclick = () => openInChat(b.dataset.chat));
}

function openInChat(path, base) { S.chatOpen = { model: path, base }; go("chat"); }

// ───────────────────────────────────────────────────────────── form engine
const PRECISION = ["auto", "fp32", "fp16", "bf16"];
const TRAIN_COMMON = (d = {}) => [
  { title: "Training", fields: [
    { k: "steps", l: "Steps", t: "number", v: d.steps, help: "Optimizer steps (overrides epochs)" },
    { k: "epochs", l: "Epochs", t: "number", v: d.epochs, step: "0.1" },
    { k: "batch-size", l: "Batch size", t: "number", v: d.bs },
    { k: "grad-accum", l: "Grad accumulation", t: "number", v: d.ga ?? 1, help: "Effective batch = batch × accum" },
    { k: "lr", l: "Learning rate", t: "text", v: d.lr, ph: d.lrph || "default" },
    { k: "warmup-steps", l: "Warmup steps", t: "number" },
    { k: "schedule", l: "LR schedule", t: "select", o: ["", "cosine", "linear", "constant"] },
    { k: "precision", l: "Precision", t: "select", o: PRECISION, v: "auto", help: "auto picks bf16 / fp16 / fp32 for your GPU" },
    { k: "save-every", l: "Save every (steps)", t: "number", v: d.save ?? 500, help: "Checkpoints make runs resumable" },
    { k: "eval-every", l: "Eval every", t: "number" },
    { k: "log-every", l: "Log every", t: "number", v: d.log ?? 10 },
    { k: "seed", l: "Seed", t: "number" },
  ] },
  { title: "Memory & speed", collapsed: true, fields: [
    { k: "grad-ckpt", l: "Gradient checkpointing", t: "toggle", v: d.ckpt, help: "Much less activation memory, ~30% slower" },
    { k: "optimizer", l: "Optimizer", t: "select", o: ["", "adamw", "adamw8bit", "adafactor", "sgd"], help: "adamw8bit needs pretrain[all]" },
    { k: "model-dtype", l: "Weight dtype", t: "select", o: ["", "fp32", "bf16", "fp16"], help: "bf16 weights only on bf16 GPUs" },
    { k: "compile", l: "torch.compile", t: "toggle", help: "Helps on Linux with modern GPUs" },
    { k: "ema", l: "EMA decay", t: "text", ph: "e.g. 0.999" },
    { k: "weight-decay", l: "Weight decay", t: "text", ph: "default" },
    { k: "workers", l: "Data workers", t: "number" },
    { k: "device", l: "Device", t: "text", ph: "auto (cuda, cuda:1, mps, cpu)" },
  ] },
];

const FORMS = {
  text: {
    kind: "train-text", title: "Text model from scratch", icon: "text", goal: "text-scratch",
    desc: "Pretrain a Llama-style language model on your own text and Hugging Face datasets. Pick the size from the data: about 20 tokens per parameter.",
    sections: [
      { title: "Data", fields: [
        { k: "data", l: "Files and folders", t: "paths", ph: "data/corpus.txt\ndata/books/", help: ".txt .md .jsonl .json .csv, one per line", span: 2 },
        { k: "hf", l: "Hugging Face datasets", t: "lines", ph: "roneneldan/TinyStories\nwikitext:wikitext-103-raw-v1@train#text", help: "repo[:config][@split][#field], one per line. Streamed.", span: 2 },
        { k: "max-tokens", l: "Max tokens", t: "text", ph: "e.g. 500M", help: "Always set this for big Hub datasets" },
        { k: "text-field", l: "Text field", t: "text", ph: "auto (text, content…)" },
      ] },
      { title: "Tokenizer", fields: [
        { k: "tokenizer", l: "Tokenizer", t: "select", o: [["bpe", "BPE (trained on your data)"], ["byte", "Byte (no training)"]], v: "bpe", help: "Use BPE for anything that should become a GGUF" },
        { k: "bpe-vocab", l: "BPE vocab size", t: "number", v: 16000 },
        { k: "seq-len", l: "Sequence length", t: "number", v: 512 },
      ] },
      { title: "Model size", fields: [
        { k: "preset", l: "Preset", t: "select", o: "textPresets", v: "small" },
        { k: "params", l: "Or a parameter count", t: "text", ph: "e.g. 25M, 80M, 350M", help: "Overrides the preset; the library designs the shape" },
        { k: "dim", l: "Hidden size", t: "number", adv: true }, { k: "layers", l: "Layers", t: "number", adv: true },
        { k: "heads", l: "Heads", t: "number", adv: true }, { k: "kv-heads", l: "KV heads", t: "number", adv: true },
        { k: "mlp-dim", l: "MLP width", t: "number", adv: true }, { k: "ctx", l: "Context length", t: "number", adv: true },
      ] },
      ...TRAIN_COMMON({ steps: 10000, bs: 16, ga: 2, save: 500 }),
      { title: "Output", fields: [
        { k: "out", l: "Output folder", t: "text", v: "runs/my-lm", req: true },
        { k: "sample-prompt", l: "Sample prompt", t: "text", ph: "Once upon a time" },
        { k: "data-check", l: "Data check", t: "select", o: ["warn", "error", "off"], v: "warn" },
        { k: "resume", l: "Resume from checkpoint", t: "text", ph: "runs/my-lm/checkpoint-500" },
      ] },
    ],
    smoke: { preset: "tiny", params: "", steps: 20, "save-every": 10, "max-tokens": "2M", "log-every": 2 },
  },
  finetune: {
    kind: "finetune", title: "Fine-tune a text model", icon: "tune", goal: "text-finetune",
    desc: "Full, LoRA or QLoRA fine-tuning of any causal LM: a Hub id like Qwen/Qwen2.5-0.5B-Instruct, a local folder, or a model you trained here. Start from an -Instruct model for a chat model.",
    sections: [
      { title: "Model & data", fields: [
        { k: "model", l: "Base model", t: "model", v: "Qwen/Qwen2.5-0.5B-Instruct", req: true, span: 2, help: "Hub id or local folder" },
        { k: "data", l: "Training data", t: "paths", ph: "data/chat.jsonl", req: true, span: 2, help: 'JSONL: {"messages":[…]}, {"prompt","response"}, {"instruction","input","output"} or {"text"}. Or hf:<repo>' },
        { k: "max-length", l: "Max length", t: "number", v: 1024 },
        { k: "val-fraction", l: "Validation fraction", t: "text", ph: "0.0" },
      ] },
      { title: "Method", fields: [
        { k: "method", l: "Method", t: "seg", o: ["lora", "qlora", "full"], v: "lora", help: "Memory: full ≈16 B/param, LoRA ≈2, QLoRA ≈0.6" },
        { k: "merge", l: "Save merged model", t: "toggle", v: true, help: "LoRA only: writes <out>/final/merged" },
        { k: "lora-r", l: "LoRA rank", t: "number", v: 16 },
        { k: "lora-alpha", l: "LoRA alpha", t: "number", v: 32 },
        { k: "target-modules", l: "Target modules", t: "text", v: "all-linear" },
      ] },
      ...TRAIN_COMMON({ epochs: 2, bs: 4, ga: 4, save: 200, lrph: "2e-4 LoRA · 2e-5 full", ckpt: true }),
      { title: "Output", fields: [
        { k: "out", l: "Output folder", t: "text", v: "runs/my-finetune", req: true },
        { k: "resume", l: "Resume from checkpoint", t: "text" },
      ] },
    ],
    smoke: { steps: 10, epochs: "", "save-every": 5, "max-length": 256, "log-every": 1 },
  },
  image: {
    kind: "train-image", title: "Text-to-image from scratch", icon: "image", goal: "image-scratch",
    desc: "Train a conditional diffusion model on captioned images. Captions come from metadata.jsonl, captions.json, <image>.txt or the file name. Good results need tens of thousands of images.",
    sections: [
      { title: "Data & model", fields: [
        { k: "data", l: "Image folder", t: "path", ph: "data/images", req: true, span: 2 },
        { k: "preset", l: "Preset", t: "select", o: "imagePresets", v: "small" },
        { k: "resolution", l: "Resolution", t: "number", ph: "preset default" },
        { k: "sample-prompt", l: "Sample prompts", t: "lines", ph: "a red cube on a table", span: 2, help: "Images are written to <out>/samples during training" },
      ] },
      ...TRAIN_COMMON({ steps: 20000, bs: 32, save: 1000 }),
      { title: "Output", fields: [
        { k: "out", l: "Output folder", t: "text", v: "runs/my-t2i", req: true },
        { k: "resume", l: "Resume from checkpoint", t: "text" },
      ] },
    ],
    smoke: { preset: "tiny", steps: 20, "save-every": 10, "batch-size": 8, "log-every": 2 },
  },
  sd: {
    kind: "finetune-image", title: "Fine-tune Stable Diffusion", icon: "wand", goal: "image-finetune",
    desc: "Teach Stable Diffusion a style or subject with LoRA (or full fine-tuning). A few hundred captioned images is plenty.",
    sections: [
      { title: "Model & data", fields: [
        { k: "model", l: "Base pipeline", t: "model", v: "stable-diffusion-v1-5/stable-diffusion-v1-5", req: true, span: 2 },
        { k: "data", l: "Image folder", t: "path", ph: "data/my_style", req: true, span: 2 },
        { k: "method", l: "Method", t: "seg", o: ["lora", "full"], v: "lora" },
        { k: "resolution", l: "Resolution", t: "number", v: 512 },
        { k: "lora-r", l: "LoRA rank", t: "number", v: 16 },
        { k: "sample-prompt", l: "Sample prompts", t: "lines", ph: "a portrait in my style", span: 2 },
      ] },
      ...TRAIN_COMMON({ steps: 1500, bs: 1, ga: 4, save: 250, ckpt: true }),
      { title: "Output", fields: [
        { k: "out", l: "Output folder", t: "text", v: "runs/my-sd-lora", req: true },
        { k: "resume", l: "Resume from checkpoint", t: "text" },
      ] },
    ],
    smoke: { steps: 5, "save-every": 5, resolution: 256, "log-every": 1 },
  },
};

let PRESETS = null;
async function presets() { if (!PRESETS) PRESETS = await api.get("/api/presets").catch(() => ({ text: [], image: [] })); return PRESETS; }

function fieldHTML(f, val) {
  const id = `f-${f.k}`;
  const v = val ?? f.v ?? "";
  const lab = `<label class="label" for="${id}">${esc(f.l)}${f.req ? ` <span class="text-white">*</span>` : ""}</label>`;
  const help = f.help ? `<div class="help">${esc(f.help)}</div>` : "";
  const span = f.span === 2 ? "sm:col-span-2" : "";
  let inner;
  switch (f.t) {
    case "select": {
      const opts = f.oResolved || f.o;
      inner = `<select id="${id}" data-k="${f.k}" class="input">${opts.map((o) => { const [val2, l] = Array.isArray(o) ? o : [o, o || "default"]; return `<option value="${esc(val2)}" ${String(val2) === String(v) ? "selected" : ""}>${esc(l)}</option>`; }).join("")}</select>`; break;
    }
    case "toggle":
      return `<div class="${span} flex items-start justify-between gap-3 rounded-lg border border-line bg-ink px-3 py-2.5"><div><div class="text-sm text-fg">${esc(f.l)}</div>${help}</div>
        <button type="button" data-k="${f.k}" data-toggle class="toggle mt-0.5 ${v === true || v === "true" ? "on" : ""}"></button></div>`;
    case "seg":
      inner = `<div class="seg" data-k="${f.k}" data-seg="${esc(v)}">${f.o.map((o) => `<button type="button" data-v="${o}" class="${o === v ? "on" : ""}">${o.toUpperCase()}</button>`).join("")}</div>`; break;
    case "lines": case "paths":
      inner = `<div class="relative"><textarea id="${id}" data-k="${f.k}" rows="2" class="input font-mono !text-[13px]" placeholder="${esc(f.ph || "")}">${esc(Array.isArray(v) ? v.join("\n") : v)}</textarea>
        ${f.t === "paths" ? `<button type="button" class="btn btn-quiet btn-sm absolute right-1.5 top-1.5" data-browse="${f.k}" data-multi="1">${icon("folder", "h-3.5 w-3.5")}Browse</button>` : ""}</div>`; break;
    case "path":
      inner = `<div class="flex gap-2"><input id="${id}" data-k="${f.k}" class="input font-mono !text-[13px]" value="${esc(v)}" placeholder="${esc(f.ph || "")}"><button type="button" class="btn btn-ghost" data-browse="${f.k}">${icon("folder")}</button></div>`; break;
    case "model":
      inner = `<div class="flex gap-2"><input id="${id}" data-k="${f.k}" list="dl-models" class="input font-mono !text-[13px]" value="${esc(v)}" placeholder="${esc(f.ph || "Hub id or folder")}"><button type="button" class="btn btn-ghost" data-browse="${f.k}" data-root="runs">${icon("folder")}</button></div>`; break;
    default:
      inner = `<input id="${id}" data-k="${f.k}" type="${f.t === "number" ? "number" : "text"}" ${f.step ? `step="${f.step}"` : ""} class="input ${f.t === "number" || f.mono ? "font-mono" : ""}" value="${esc(v)}" placeholder="${esc(f.ph || "")}">`;
  }
  return `<div class="${span}">${lab}${inner}${help}</div>`;
}

function readForm(root) {
  const out = {};
  $$("[data-k]", root).forEach((el) => {
    const k = el.dataset.k;
    if (el.hasAttribute("data-toggle")) { if (el.classList.contains("on")) out[k] = true; return; }
    if (el.hasAttribute("data-seg")) { out[k] = el.dataset.seg; return; }
    let val = el.value?.trim?.() ?? "";
    if (!val) return;
    if (el.tagName === "TEXTAREA") val = val.split("\n").map((x) => x.trim()).filter(Boolean);
    else if (el.type === "number") val = Number(val);
    out[k] = val;
  });
  return out;
}

function setFormValues(root, vals) {
  for (const [k, v] of Object.entries(vals)) {
    const el = $(`[data-k="${k}"]`, root);
    if (!el) continue;
    if (el.hasAttribute("data-toggle")) el.classList.toggle("on", !!v);
    else if (el.hasAttribute("data-seg")) { el.dataset.seg = v; $$("button", el).forEach((b) => b.classList.toggle("on", b.dataset.v === v)); }
    else el.value = Array.isArray(v) ? v.join("\n") : (v ?? "");
  }
}

function wireForm(root, onChange) {
  root.addEventListener("click", (e) => {
    const t = e.target.closest("[data-toggle]"); if (t) { t.classList.toggle("on"); onChange(); }
    const s = e.target.closest(".seg[data-seg] button"); if (s) { const seg = s.parentElement; seg.dataset.seg = s.dataset.v; $$("button", seg).forEach((b) => b.classList.toggle("on", b === s)); onChange(); }
    const b = e.target.closest("[data-browse]"); if (b) {
      pickPath({ root: b.dataset.root || "data", multi: !!b.dataset.multi }).then((p) => {
        if (!p) return; const el = $(`[data-k="${b.dataset.browse}"]`, root);
        el.value = b.dataset.multi && el.value.trim() ? el.value.trim() + "\n" + p : p; onChange();
      });
    }
    const sec = e.target.closest("[data-sec-toggle]"); if (sec) { sec.parentElement.querySelector("[data-sec-body]").classList.toggle("hidden"); sec.querySelector("svg").classList.toggle("rotate-90"); }
  });
  root.addEventListener("input", onChange);
  root.addEventListener("change", onChange);
}

async function pickPath({ root = "data", multi = false } = {}) {
  return new Promise((resolve) => {
    let cur = root;
    const m = modal(`<div class="flex items-center justify-between border-b border-line px-5 py-3"><div class="h2">Pick a file or folder</div><button class="btn btn-quiet btn-icon" data-close>${icon("x")}</button></div>
      <div class="flex items-center gap-2 border-b border-line px-5 py-2"><div class="seg">${["data", "runs", "exports", "outputs"].map((r) => `<button data-root="${r}" class="${r === root ? "on" : ""}">${r}</button>`).join("")}</div><div id="pp-path" class="truncate font-mono text-xs text-dim"></div></div>
      <div id="pp-list" class="min-h-[240px] flex-1 overflow-y-auto p-2"></div>
      <div class="flex items-center justify-between gap-2 border-t border-line p-3"><span class="text-xs text-dim">Paths are relative to the workspace</span><button class="btn btn-primary btn-sm" id="pp-this">Use this folder</button></div>`, { onClose: () => resolve(null) });
    const load = async (p) => {
      cur = p;
      $("#pp-path", m.el).textContent = p || "/";
      try {
        const d = await api.get("/api/browse?path=" + encodeURIComponent(p));
        const up = p.includes("/") ? p.split("/").slice(0, -1).join("/") : null;
        $("#pp-list", m.el).innerHTML = (up !== null ? `<button data-dir="${esc(up)}" class="flex w-full items-center gap-2 rounded-md px-3 py-1.5 text-left text-sm text-muted hover:bg-white/5">${icon("folder")}..</button>` : "") +
          (d.items.length ? d.items.map((it) => `<button data-${it.dir ? "dir" : "file"}="${esc(it.path)}" class="flex w-full items-center gap-2 rounded-md px-3 py-1.5 text-left text-sm hover:bg-white/5">
            ${icon(it.dir ? "folder" : "file")}<span class="flex-1 truncate font-mono text-[13px]">${esc(it.name)}</span><span class="text-[11px] text-dim">${it.dir ? "" : fmt.bytes(it.size)}</span></button>`).join("")
            : `<div class="p-6 text-center text-sm text-dim">Empty. Upload files on the Data page.</div>`);
      } catch (e) { $("#pp-list", m.el).innerHTML = `<div class="p-6 text-sm text-dim">${esc(e.message)}</div>`; }
    };
    m.el.addEventListener("click", (e) => {
      const r = e.target.closest("[data-root]"); if (r) { $$("[data-root]", m.el).forEach((x) => x.classList.toggle("on", x === r)); load(r.dataset.root); }
      const d = e.target.closest("[data-dir]"); if (d) load(d.dataset.dir);
      const f = e.target.closest("[data-file]"); if (f) { resolve(f.dataset.file); m.el.remove(); }
    });
    $("#pp-this", m.el).onclick = () => { resolve(cur); m.el.remove(); };
    load(root);
  });
}

// ───────────────────────────────────────────────────────────── train pages
async function pageTrain(v, which) {
  const F = FORMS[which];
  const P = await presets();
  const [info, models] = await Promise.all([api.get("/api/info"), api.get("/api/models")]);
  S.info = info;
  const prefill = S.prefill || {}; S.prefill = null;
  for (const sec of F.sections) for (const f of sec.fields) {
    if (f.o === "textPresets") f.oResolved = P.text.map((p) => [p.name, `${p.name} · ${fmt.num(p.params)} params`]);
    if (f.o === "imagePresets") f.oResolved = P.image.map((p) => [p.name, `${p.name} · ${p.resolution}px ${p.space}`]);
  }
  const modelOpts = [...models.local.filter((m) => !m.checkpoint).map((m) => m.rel), ...models.hub.map((m) => m.path),
    "Qwen/Qwen2.5-1.5B-Instruct", "meta-llama/Llama-3.2-1B-Instruct", "stable-diffusion-v1-5/stable-diffusion-v1-5"];
  const secHTML = (sec, i) => {
    const basic = sec.fields.filter((f) => !f.adv), adv = sec.fields.filter((f) => f.adv);
    return `<section class="card">
      <button type="button" class="flex w-full items-center justify-between px-5 py-3.5" data-sec-toggle><span class="h2">${esc(sec.title)}</span>${icon("chev", `h-4 w-4 text-dim transition ${sec.collapsed ? "" : "rotate-90"}`)}</button>
      <div data-sec-body class="${sec.collapsed ? "hidden" : ""} border-t border-line px-5 py-5">
        <div class="grid gap-4 sm:grid-cols-2">${basic.map((f) => fieldHTML(f, prefill[f.k])).join("")}</div>
        ${adv.length ? `<details class="mt-4"><summary class="cursor-pointer text-xs text-muted hover:text-white">Exact shape (only when you need it)</summary><div class="mt-3 grid gap-4 sm:grid-cols-3">${adv.map((f) => fieldHTML(f, prefill[f.k])).join("")}</div></details>` : ""}
      </div></section>`;
  };
  v.innerHTML = page(F.title, F.desc, `<a href="#/mission" class="btn btn-ghost">${icon("target")}Guided mission</a>`, `
    <datalist id="dl-models">${modelOpts.map((m) => `<option value="${esc(m)}">`).join("")}</datalist>
    <div class="grid gap-6 lg:grid-cols-3">
      <form id="tf" class="space-y-4 lg:col-span-2" onsubmit="return false">${F.sections.map(secHTML).join("")}</form>
      <aside class="space-y-4 lg:sticky lg:top-6 lg:self-start">
        <div class="card card-pad">
          <div class="flex items-center justify-between"><div class="h2">Launch</div><span class="badge">${esc(F.kind)}</span></div>
          <p class="mt-2 text-xs leading-relaxed text-muted">Always smoke-test first: same settings, tiny model, a few steps, to check data loading, saving and generation in about a minute.</p>
          <div class="mt-4 grid gap-2">
            <button id="b-smoke" class="btn btn-ghost">${icon("zap")}Smoke test</button>
            <button id="b-run" class="btn btn-primary">${icon("play")}Start training</button>
          </div>
        </div>
        <div class="card">
          <div class="flex items-center justify-between border-b border-line px-4 py-2.5"><span class="text-xs font-medium text-muted">${icon("term", "inline h-3.5 w-3.5 mr-1")} Command</span><button id="b-copy" class="btn btn-quiet btn-sm">${icon("copy", "h-3.5 w-3.5")}</button></div>
          <pre id="cmd" class="max-h-64 overflow-auto whitespace-pre-wrap break-all p-4 font-mono text-[11.5px] leading-relaxed text-zinc-300"></pre>
        </div>
        <div class="card card-pad" id="adv-card"><div class="h2">Advisor</div><div id="adv" class="mt-2 text-xs text-muted">Reading your hardware…</div></div>
      </aside>
    </div>`);
  const form = $("#tf", v);
  const update = debounce(async () => {
    const r = await api.post("/api/jobs/preview", { kind: F.kind, params: readForm(form) });
    const cmdEl = $("#cmd", v); if (!cmdEl) return;
    cmdEl.textContent = r.cmd ? r.cmd.replace(/ --/g, " \\\n  --") : "⚠ " + r.error;
  }, 200);
  wireForm(form, update); update();
  $("#b-copy", v).onclick = () => copyText($("#cmd", v).textContent.replace(/ \\\n  /g, " "));

  const launch = async (smoke) => {
    const p = readForm(form);
    for (const sec of F.sections) for (const f of sec.fields) if (f.req && (p[f.k] == null || p[f.k] === "" || (Array.isArray(p[f.k]) && !p[f.k].length))) return toast(`${f.l} is required`, "error");
    if (F.kind === "train-text" && !p.data && !p.hf) return toast("Add files or a Hugging Face dataset", "error");
    if (smoke) { Object.assign(p, F.smoke); for (const k in F.smoke) if (F.smoke[k] === "") delete p[k]; p.out = (p.out || "runs/x") + "-smoke"; delete p.resume; }
    try {
      const j = await api.post("/api/jobs", { kind: F.kind, params: p, title: `${smoke ? "Smoke test · " : ""}${F.title}` });
      toast(smoke ? "Smoke test queued" : "Training queued"); go("jobs/" + j.id);
    } catch (e) { toast(e.message, "error"); }
  };
  $("#b-smoke", v).onclick = () => launch(true);
  $("#b-run", v).onclick = () => launch(false);

  // advisor
  const g = info.gpu;
  const vram = g?.vram ? g.vram / 2 ** 30 : 0;
  const body = { goal: F.goal, vram_gb: vram, gpu_name: g?.name || "", bf16: !!g?.bf16, backend: g?.backend || (g ? "cuda" : "cpu"), cc: g?.cc || null };
  if (F.goal === "text-finetune") body.base_params = guessParams($(`[data-k="model"]`, form).value);
  try {
    const r = await api.post("/api/advisor", body);
    $("#adv", v).innerHTML = `<div class="mb-2 font-mono text-[11px] text-dim">${esc(g?.name || "CPU")} · ${vram ? vram.toFixed(1) + " GB" : "no GPU"}</div>
      <ul class="space-y-1.5">${[...r.notes, ...r.warnings.map((w) => "⚠ " + w)].map((n) => `<li class="leading-relaxed">${esc(n)}</li>`).join("")}</ul>
      <div class="mt-3 flex flex-wrap gap-1">${Object.entries(r.settings).map(([k, x]) => `<span class="badge">${esc(k)}=${esc(x)}</span>`).join("")}</div>
      <button id="b-apply" class="btn btn-ghost btn-sm mt-3 w-full">${icon("spark", "h-3.5 w-3.5")}Apply recommended settings</button>`;
    $("#b-apply", v).onclick = () => { setFormValues(form, r.settings); update(); toast("Applied"); };
    if (prefill.__advise) { setFormValues(form, r.settings); setFormValues(form, prefill); update(); }
  } catch (e) { $("#adv", v).textContent = e.message; }
}

function guessParams(id) {
  const m = String(id || "").match(/(\d+(?:\.\d+)?)\s*([MB])\b/i);
  return m ? m[1] + m[2].toUpperCase() : "0.5B";
}

// ───────────────────────────────────────────────────────────── jobs
async function pageJobs(v) {
  const render = () => {
    const js = S.jobs;
    $("#jobs-body", v).innerHTML = js.length ? js.map((j) => `<tr class="cursor-pointer" data-id="${j.id}">
      <td><div class="text-sm text-fg">${esc(j.title)}</div><div class="max-w-[520px] truncate font-mono text-[11px] text-dim">${esc(j.cmd)}</div></td>
      <td>${statusBadge(j.status)}</td>
      <td class="font-mono text-xs text-muted">${j.started ? fmt.dur((j.ended || Date.now() / 1000) - j.started) : "–"}</td>
      <td class="text-xs text-dim">${fmt.ago(j.created)}</td></tr>`).join("")
      : `<tr><td colspan="4" class="py-12 text-center text-sm text-dim">No jobs yet.</td></tr>`;
  };
  v.innerHTML = page("Jobs", "Every training run, benchmark and conversion runs as its own process. Close the browser and it keeps going.", "",
    `<div class="card overflow-x-auto"><table class="table"><thead><tr><th>Job</th><th>Status</th><th>Duration</th><th>Created</th></tr></thead><tbody id="jobs-body"></tbody></table></div>`);
  v.addEventListener("click", (e) => { const r = e.target.closest("tr[data-id]"); if (r) go("jobs/" + r.dataset.id); });
  S.jobs = await api.get("/api/jobs"); render();
  const t = setInterval(render, 3000);
  return () => clearInterval(t);
}

function Terminal(el) {
  const lines = []; let cur = "", reset = false; const MAX = 4000;
  return {
    write(chunk) {
      chunk = chunk.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "");
      for (const part of chunk.split(/(\r\n|\r|\n)/)) {
        if (part === "\n" || part === "\r\n") { lines.push(cur); cur = ""; reset = false; }
        else if (part === "\r") reset = true;
        else if (part) { if (reset) { cur = part; reset = false; } else cur += part; }
      }
      if (lines.length > MAX) lines.splice(0, lines.length - MAX);
      const stick = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
      el.textContent = lines.join("\n") + (cur ? "\n" + cur : "");
      if (stick) el.scrollTop = el.scrollHeight;
    },
    get current() { return cur; },
    get all() { return lines; },
  };
}

function parseTqdm(line) {
  const m = line && line.match(/(\d+)\/(\d+)\s*\[([\d:]+)<([\d:?]+)/);
  if (!m) return null;
  const toS = (s) => s.includes("?") ? null : s.split(":").reduce((a, b) => a * 60 + +b, 0);
  return { n: +m[1], total: +m[2], elapsed: toS(m[3]), eta: toS(m[4]) };
}

// SVG line chart with crosshair tooltip. series: [{name, pts:[[x,y]], dash}]
function lineChart(el, series, { yLabel = "", height = 240, log = false } = {}) {
  const all = series.flatMap((s) => s.pts);
  if (!all.length) { el.innerHTML = `<div class="grid h-[${height}px] place-items-center text-sm text-dim" style="height:${height}px">Waiting for the first logged step…</div>`; return; }
  const W = el.clientWidth || 600, H = height, P = { l: 52, r: 16, t: 14, b: 26 };
  const tf = (y) => (log ? Math.log10(Math.max(y, 1e-8)) : y);
  const xs = all.map((p) => p[0]), ys = all.map((p) => tf(p[1]));
  let x0 = Math.min(...xs), x1 = Math.max(...xs); if (x0 === x1) x1 = x0 + 1;
  let y0 = Math.min(...ys), y1 = Math.max(...ys); const pad = (y1 - y0 || 1) * 0.08; y0 -= pad; y1 += pad;
  const sx = (x) => P.l + ((x - x0) / (x1 - x0)) * (W - P.l - P.r);
  const sy = (y) => P.t + (1 - (tf(y) - y0) / (y1 - y0)) * (H - P.t - P.b);
  const ticks = 4, yt = [], xt = [];
  for (let i = 0; i <= ticks; i++) yt.push(y0 + ((y1 - y0) * i) / ticks);
  for (let i = 0; i <= 5; i++) { const x = Math.round(x0 + ((x1 - x0) * i) / 5); if (!xt.includes(x)) xt.push(x); }
  const yv = (t) => (log ? 10 ** t : t);
  el.innerHTML = `<div class="relative"><svg width="${W}" height="${H}" class="block">
    ${yt.map((t) => { const y = P.t + (1 - (t - y0) / (y1 - y0)) * (H - P.t - P.b); return `<line x1="${P.l}" x2="${W - P.r}" y1="${y}" y2="${y}" stroke="#1f1f25"/><text x="${P.l - 8}" y="${y + 3.5}" text-anchor="end" font-size="10" fill="#6b6b76" font-family="ui-monospace,monospace">${fmt.num(yv(t))}</text>`; }).join("")}
    ${xt.map((x) => `<text x="${sx(x)}" y="${H - 8}" text-anchor="middle" font-size="10" fill="#6b6b76" font-family="ui-monospace,monospace">${fmt.num(Math.round(x))}</text>`).join("")}
    ${series.map((s) => s.pts.length ? `<path d="${s.pts.map((p, i) => `${i ? "L" : "M"}${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join("")}" fill="none" stroke="${s.color || "#fff"}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" ${s.dash ? 'stroke-dasharray="5 4"' : ""}/>` +
      (s.pts.length < 40 ? s.pts.map((p) => `<circle cx="${sx(p[0])}" cy="${sy(p[1])}" r="${s.dash ? 4 : 2.5}" fill="${s.dash ? "#111114" : s.color || "#fff"}" stroke="${s.color || "#fff"}" stroke-width="2"/>`).join("") : "") : "").join("")}
    <line id="xh" y1="${P.t}" y2="${H - P.b}" stroke="#6b6b76" stroke-dasharray="3 3" visibility="hidden"/>
    <rect x="${P.l}" y="${P.t}" width="${W - P.l - P.r}" height="${H - P.t - P.b}" fill="transparent" id="hit"/>
  </svg><div id="tt" class="pointer-events-none absolute hidden rounded-lg border border-line bg-black/95 px-3 py-2 text-xs shadow-xl"></div></div>
  ${series.length > 1 ? `<div class="mt-2 flex gap-4 pl-[52px] text-[11px] text-muted">${series.map((s) => `<span class="flex items-center gap-1.5"><svg width="18" height="6"><line x1="0" x2="18" y1="3" y2="3" stroke="${s.color || "#fff"}" stroke-width="2" ${s.dash ? 'stroke-dasharray="4 3"' : ""}/></svg>${esc(s.name)}</span>`).join("")}</div>` : ""}`;
  const hit = $("#hit", el), xh = $("#xh", el), tt = $("#tt", el);
  hit.addEventListener("mousemove", (e) => {
    const r = hit.getBoundingClientRect(); const mx = e.clientX - r.left + P.l;
    const x = x0 + ((mx - P.l) / (W - P.l - P.r)) * (x1 - x0);
    const rows = series.map((s) => { if (!s.pts.length) return null; let best = s.pts[0]; for (const p of s.pts) if (Math.abs(p[0] - x) < Math.abs(best[0] - x)) best = p; return [s, best]; }).filter(Boolean);
    if (!rows.length) return;
    const step = rows[0][1][0];
    xh.setAttribute("x1", sx(step)); xh.setAttribute("x2", sx(step)); xh.setAttribute("visibility", "visible");
    tt.innerHTML = `<div class="mb-1 font-mono text-dim">step ${step}</div>` + rows.map(([s, p]) => `<div class="flex justify-between gap-4"><span class="text-muted">${esc(s.name)}</span><span class="font-mono text-white">${fmt.num(p[1])}</span></div>`).join("");
    tt.classList.remove("hidden");
    const left = sx(step) + 12; tt.style.left = (left + 160 > W ? sx(step) - 172 : left) + "px"; tt.style.top = "10px";
  });
  hit.addEventListener("mouseleave", () => { xh.setAttribute("visibility", "hidden"); tt.classList.add("hidden"); });
}

async function pageJob(v, id) {
  let job = await api.get(`/api/jobs/${id}`);
  let metrics = job.metrics || [];
  let chartKey = "loss";
  v.innerHTML = page(esc(job.title), `<span class="font-mono text-xs">${esc(job.id)}</span>`,
    `<div id="job-actions" class="flex flex-wrap gap-2"></div>`, `
    <div id="job-tiles" class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6"></div>
    <div id="job-progress" class="mt-4"></div>
    <div id="chart-card" class="card mt-4 ${metrics.length || /train|finetune/.test(job.kind) ? "" : "hidden"}">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3"><div class="h2">Training curves</div>
        <div class="seg" id="chart-seg">${["loss", "lr", "throughput", "grad_norm"].map((k) => `<button data-c="${k}" class="${k === chartKey ? "on" : ""}">${k === "throughput" ? "speed" : k.replace("_", " ")}</button>`).join("")}</div></div>
      <div id="chart" class="px-4 py-4"></div>
    </div>
    <div id="result-card"></div>
    <div id="samples-card"></div>
    <div class="card mt-4"><div class="flex items-center justify-between border-b border-line px-5 py-3"><div class="h2">Output</div>
      <div class="flex gap-1"><button id="b-copycmd" class="btn btn-quiet btn-sm">${icon("copy", "h-3.5 w-3.5")}Command</button><button id="b-copylog" class="btn btn-quiet btn-sm">${icon("copy", "h-3.5 w-3.5")}Log</button></div></div>
      <div id="term" class="term !rounded-none !rounded-b-xl !border-0 h-[420px]"></div></div>`);
  const term = Terminal($("#term", v));
  $("#b-copycmd", v).onclick = () => copyText(job.cmd);
  $("#b-copylog", v).onclick = () => copyText(term.all.join("\n") + "\n" + term.current);
  $("#chart-seg", v).onclick = (e) => { const b = e.target.closest("[data-c]"); if (!b) return; chartKey = b.dataset.c; $$("#chart-seg button", v).forEach((x) => x.classList.toggle("on", x === b)); drawChart(); };

  const drawChart = () => {
    const tr = metrics.filter((r) => r[chartKey] != null && r.loss !== undefined || (chartKey !== "loss" && r[chartKey] != null));
    const series = [];
    if (chartKey === "loss") {
      series.push({ name: "train loss (smoothed)", pts: metrics.filter((r) => r.smooth_loss != null).map((r) => [r.step, r.smooth_loss]) });
      const ev = metrics.filter((r) => r.eval_loss != null).map((r) => [r.step, r.eval_loss]);
      if (ev.length) series.push({ name: "eval loss", pts: ev, dash: true, color: "#9a9aa5" });
    } else series.push({ name: chartKey, pts: tr.map((r) => [r.step, r[chartKey]]) });
    lineChart($("#chart", v), series, { log: false });
  };

  const renderTiles = () => {
    const last = [...metrics].reverse().find((r) => r.loss != null) || {};
    const ev = [...metrics].reverse().find((r) => r.eval_loss != null);
    const tq = parseTqdm(term.current) || parseTqdm([...term.all].reverse().find((l) => /\d+\/\d+ \[/.test(l)));
    const dur = job.started ? (job.ended || Date.now() / 1000) - job.started : null;
    const unit = /image/.test(job.kind) ? "img/s" : "tok/s";
    $("#job-tiles", v).innerHTML = [
      ["Status", statusBadge(job.status)],
      ["Step", tq ? `${tq.n} / ${tq.total}` : last.step ?? "–"],
      ["Loss", last.loss != null ? last.loss.toFixed(4) : "–"],
      [ev ? "Eval loss" : "LR", ev ? ev.eval_loss.toFixed(4) : last.lr != null ? last.lr.toExponential(2) : "–"],
      ["Speed", last.throughput != null ? `${fmt.num(last.throughput)} ${unit}` : "–"],
      [job.status === "running" ? "ETA" : "Duration", job.status === "running" && tq?.eta != null ? fmt.dur(tq.eta) : fmt.dur(dur)],
    ].map(([k, x]) => `<div class="tile"><div class="tile-k">${k}</div><div class="tile-v !text-base">${x}</div></div>`).join("");
    $("#job-progress", v).innerHTML = tq && job.status === "running" ? `<div class="flex items-center gap-3"><div class="flex-1">${bar(tq.n / tq.total)}</div><span class="font-mono text-xs text-muted">${((tq.n / tq.total) * 100).toFixed(1)}%</span></div>` : "";
  };

  const renderActions = () => {
    const a = [];
    if (["running", "queued", "detached"].includes(job.status)) a.push(`<button data-a="stop" class="btn btn-primary">${icon("stop")}Stop</button>`);
    else {
      if (job.checkpoint && /train|finetune/.test(job.kind) && job.status !== "done") a.push(`<button data-a="resume" class="btn btn-primary">${icon("play")}Resume from ${esc(job.checkpoint.split("/").pop())}</button>`);
      a.push(`<button data-a="rerun" class="btn btn-ghost">${icon("refresh")}Run again</button>`);
      if (job.final) {
        const merged = job.params?.merge && job.kind === "finetune" ? job.final + "/merged" : null;
        a.push(`<button data-a="chat" class="btn btn-ghost">${icon(/image/.test(job.kind) ? "image" : "chat")}Try the model</button>`);
        if (merged) a.push(`<button data-a="chatm" class="btn btn-ghost">${icon("chat")}Try merged</button>`);
        if (job.kind === "train-text") a.push(`<button data-a="export" class="btn btn-ghost">${icon("download")}Export HF</button>`);
      }
      a.push(`<button data-a="del" class="btn btn-quiet btn-icon" title="Delete job record">${icon("trash")}</button>`);
    }
    $("#job-actions", v).innerHTML = a.join("");
  };
  $("#job-actions", v).onclick = async (e) => {
    const b = e.target.closest("[data-a]"); if (!b) return;
    try {
      switch (b.dataset.a) {
        case "stop": await api.post(`/api/jobs/${id}/stop`); toast("Stopping… a checkpoint is kept if one was saved"); break;
        case "resume": { const j = await api.post(`/api/jobs/${id}/resume`); go("jobs/" + j.id); break; }
        case "rerun": { const j = await api.post(`/api/jobs/${id}/rerun`); go("jobs/" + j.id); break; }
        case "chat": openInChat(job.final); break;
        case "chatm": openInChat(job.final + "/merged"); break;
        case "export": { const j = await api.post("/api/jobs", { kind: "export-hf", params: { model: job.final, out: "exports/" + job.final.split("/").slice(-2, -1)[0] + "-hf" } }); go("jobs/" + j.id); break; }
        case "del": if (await confirmBox("Delete this job record?", "The log is removed. Models in the output folder are kept.", "Delete")) { await api.del(`/api/jobs/${id}`); go("jobs"); } break;
      }
    } catch (err) { toast(err.message, "error"); }
  };

  const renderResult = () => {
    const r = job.result;
    const card = $("#result-card", v);
    if (!r) { card.innerHTML = ""; return; }
    if (job.kind === "gpu") card.innerHTML = `<div class="mt-4">${gpuReportHTML(r)}</div>`;
    else if (job.kind === "check-data") card.innerHTML = `<div class="mt-4">${dataCheckHTML(r)}</div>`;
    else if (job.kind === "inspect") card.innerHTML = `<div class="mt-4">${inspectHTML(r)}</div>`;
  };
  const renderSamples = () => {
    const imgs = (job.samples || []).filter((s) => /\.(png|jpg)$/i.test(s));
    $("#samples-card", v).innerHTML = imgs.length ? `<div class="card mt-4"><div class="border-b border-line px-5 py-3 h2">Samples</div>
      <div class="grid grid-cols-3 gap-2 p-4 sm:grid-cols-4 lg:grid-cols-6">${imgs.slice(0, 24).map((s) => `<a href="/api/file?path=${encodeURIComponent(s)}" target="_blank" class="group"><img src="/api/file?path=${encodeURIComponent(s)}" class="aspect-square w-full rounded-lg border border-line object-cover [image-rendering:pixelated] group-hover:border-white"><div class="mt-1 truncate font-mono text-[10px] text-dim">${esc(s.split("/").pop())}</div></a>`).join("")}</div></div>` : "";
  };

  renderActions(); renderResult(); renderSamples(); drawChart(); renderTiles();

  // live log
  const es = new EventSource(`/api/jobs/${id}/stream`);
  es.addEventListener("log", (e) => { term.write(JSON.parse(e.data)); renderTiles(); });
  es.addEventListener("status", (e) => { const d = JSON.parse(e.data); Object.assign(job, d); renderActions(); renderTiles(); });
  es.addEventListener("end", () => es.close());
  es.onerror = () => {};
  let alive = true;
  (async () => {
    while (alive) {
      await sleep(2500);
      if (!alive) break;
      try {
        const d = await api.get(`/api/jobs/${id}?metrics_since=${metrics.length}`);
        const was = job.status; const nNew = d.metrics.length;
        metrics = metrics.concat(d.metrics); delete d.metrics; Object.assign(job, d);
        if (nNew) drawChart();
        renderTiles(); renderSamples();
        if (was !== job.status) { renderActions(); renderResult(); }
        if (!["running", "queued", "detached"].includes(job.status) && !nNew) { renderActions(); renderResult(); if (was === job.status) break; }
      } catch { /* ignore */ }
    }
  })();
  const onResize = debounce(drawChart, 150); window.addEventListener("resize", onResize);
  return () => { alive = false; es.close(); window.removeEventListener("resize", onResize); };
}

// ───────────────────────────────────────────────────────────── GPU lab
function gpuReportHTML(r) {
  if (!r) return "";
  const t = r.tflops || {};
  const modes = ["full", "full-8bit", "lora", "qlora", "inference"];
  const p = r.probe;
  return `<div class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      <div class="tile col-span-2"><div class="tile-k">Device</div><div class="tile-v truncate !text-base">${esc(r.name)}</div><div class="mt-0.5 font-mono text-[11px] text-dim">${esc(r.backend)}${r.compute_capability ? " · cc " + esc(r.compute_capability) : ""} · torch ${esc(String(r.torch_version).split("+")[0])}</div></div>
      <div class="tile"><div class="tile-k">Memory</div><div class="tile-v">${fmt.bytes(r.total_memory)}</div></div>
      ${["fp32", "fp16", "bf16"].map((k) => `<div class="tile"><div class="tile-k">${k} TFLOPS</div><div class="tile-v">${t[k] != null ? (+t[k]).toFixed(2) : "–"}</div></div>`).join("")}
    </div>
    <div class="mt-3 flex flex-wrap gap-2">
      <span class="badge">bandwidth ${r.bandwidth_gbs ? (+r.bandwidth_gbs).toFixed(0) + " GB/s" : "–"}</span>
      <span class="badge">bf16 ${r.bf16 ? "yes" : "no"}</span><span class="badge">fp16 ${r.fp16 ? "yes" : "no"}</span>
      <span class="badge">flash attention ${r.flash_attention ? "yes" : "no"}</span>${r.multiprocessors ? `<span class="badge">${r.multiprocessors} SMs</span>` : ""}
    </div>
    ${p ? `<div class="card card-pad mt-4"><div class="h2">Probe: real training steps</div><p class="sub mt-1">Largest text model that trained: <b class="text-white">${esc(p.largest?.preset || "none")}</b>${p.largest?.params ? ` (${fmt.num(p.largest.params)} params)` : ""} at seq ${p.seq_len}, batch ${p.batch_size}, ${esc(p.precision)}.</p></div>` : ""}
    <div class="card mt-4 overflow-x-auto"><div class="border-b border-line px-5 py-3"><div class="h2">What can this GPU train?</div><p class="mt-0.5 text-xs text-dim">Best option per model. Memory in GB is an estimate.</p></div>
      <table class="table"><thead><tr><th>Model</th><th>Best option</th>${modes.map((m) => `<th class="text-right">${m}</th>`).join("")}<th class="text-right">est. tok/s</th></tr></thead><tbody>
      ${(r.verdicts || []).map((x) => `<tr><td class="text-sm">${esc(x.model)}</td><td>${x.best === "none" ? `<span class="badge">too big</span>` : `<span class="badge !border-white/40 !text-white">${esc(x.best)}</span>`}</td>
        ${modes.map((m) => `<td class="text-right font-mono text-xs ${x.fits?.[m] ? "text-white" : "text-dim line-through decoration-dim/50"}">${x.memory_gb?.[m] ?? "–"}</td>`).join("")}
        <td class="text-right font-mono text-xs text-muted">${x.est_tokens_per_s ? fmt.num(x.est_tokens_per_s) : "–"}</td></tr>`).join("")}
      </tbody></table></div>`;
}

async function pageGpu(v) {
  const last = await api.get("/api/gpu/last");
  v.innerHTML = page("GPU lab", "Measure TFLOPS and memory bandwidth, then see which model sizes and training modes fit. The probe runs real training steps on growing models.",
    `<label class="flex items-center gap-2 text-sm text-muted"><button type="button" class="toggle" id="t-probe"></button>Probe</label>
     <label class="flex items-center gap-2 text-sm text-muted"><button type="button" class="toggle" id="t-quick"></button>Quick</label>
     <button id="b-bench" class="btn btn-primary">${icon("zap")}Run benchmark</button>`,
    `<div id="gpu-body">${last.report ? `<div class="mb-3 text-xs text-dim">Last run ${fmt.ago(last.when)} · <a class="underline hover:text-white" href="#/jobs/${last.job}">job</a></div>` + gpuReportHTML(last.report)
      : `<div class="card grid place-items-center px-6 py-16 text-center"><div class="icon-box !h-12 !w-12">${icon("cpu", "h-6 w-6")}</div><div class="h2 mt-4">No benchmark yet</div><p class="sub mt-1 max-w-md">Run it once; it takes about a minute (longer with probe). Close other GPU apps first for honest numbers.</p></div>`}</div>`);
  $$(".toggle", v).forEach((t) => t.onclick = () => t.classList.toggle("on"));
  $("#b-bench", v).onclick = async () => {
    const j = await api.post("/api/jobs", { kind: "gpu", params: { probe: $("#t-probe", v).classList.contains("on"), quick: $("#t-quick", v).classList.contains("on") } });
    go("jobs/" + j.id);
  };
}

// ───────────────────────────────────────────────────────────── data
function dataCheckHTML(r) {
  if (!r) return "";
  const ok = r.ok;
  return `<div class="card card-pad ${ok ? "" : "!border-white/60"}">
    <div class="flex items-center gap-2">${icon(ok ? "check" : "alert")}<div class="h2">${ok ? "Enough data for this size" : "Verdict: " + esc(String(r.verdict).replace(/-/g, " "))}</div></div>
    <div class="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
      <div class="tile"><div class="tile-k">Tokens</div><div class="tile-v">${fmt.num(r.tokens)}</div></div>
      <div class="tile"><div class="tile-k">Model params</div><div class="tile-v">${fmt.num(r.params)}</div></div>
      <div class="tile"><div class="tile-k">Tokens / param</div><div class="tile-v">${(+r.tokens_per_param).toFixed(2)}</div></div>
      <div class="tile"><div class="tile-k">Suits</div><div class="tile-v">${fmt.num(r.recommended_params)}${r.recommended_preset ? ` <span class="text-xs text-dim">${esc(r.recommended_preset)}</span>` : ""}</div></div>
    </div>
    ${r.epochs != null ? `<p class="sub mt-3">Planned run: ${fmt.num(r.planned_tokens)} tokens = ${(+r.epochs).toFixed(2)} epochs.</p>` : ""}
    ${(r.notes || []).length ? `<ul class="mt-3 space-y-1 text-sm text-muted">${r.notes.map((n) => `<li>· ${esc(n)}</li>`).join("")}</ul>` : ""}
    <div class="mt-4 flex gap-2"><button class="btn btn-ghost btn-sm" onclick="go('train/text',{params:'${fmt.num(r.recommended_params)}'})">${icon("text", "h-3.5 w-3.5")}Train a ${fmt.num(r.recommended_params)} model</button></div>
  </div>`;
}

async function pageData(v) {
  v.innerHTML = page("Data", "Upload corpora, chat JSONL and image folders into the workspace, check whether your data is enough, and preview files.",
    `<button id="b-new" class="btn btn-ghost">${icon("edit")}New from text</button>`, `
    <div class="grid gap-6 lg:grid-cols-3">
      <div class="space-y-4 lg:col-span-2">
        <div id="drop" class="card grid place-items-center border-dashed px-6 py-10 text-center transition">
          <div class="icon-box !h-11 !w-11">${icon("upload", "h-5 w-5")}</div>
          <div class="h2 mt-3">Drop files or a folder here</div>
          <p class="sub mt-1">Text, JSONL, CSV, or images with metadata.jsonl / .txt captions</p>
          <div class="mt-4 flex flex-wrap justify-center gap-2">
            <label class="btn btn-primary">${icon("file")}Choose files<input id="in-files" type="file" multiple class="hidden"></label>
            <label class="btn btn-ghost">${icon("folder")}Choose folder<input id="in-dir" type="file" webkitdirectory multiple class="hidden"></label>
            <input id="in-folder" class="input !w-44 font-mono !text-xs" placeholder="into subfolder (optional)">
          </div>
          <div id="up-prog" class="mt-4 hidden w-full max-w-sm"></div>
        </div>
        <div class="card overflow-x-auto"><table class="table"><thead><tr><th>Name</th><th>Type</th><th class="text-right">Size</th><th></th></tr></thead><tbody id="data-body"></tbody></table></div>
        <div id="preview"></div>
      </div>
      <aside class="space-y-4">
        <div class="card card-pad">
          <div class="h2">Is my data enough?</div><p class="mt-1 text-xs text-muted">Counts tokens and compares them with the model size (about 20 tokens per parameter is compute-optimal).</p>
          <div id="cd-form" class="mt-4 space-y-3">
            ${fieldHTML({ k: "data", l: "Files / folders", t: "paths", ph: "data/corpus.txt" })}
            ${fieldHTML({ k: "hf", l: "HF datasets", t: "lines", ph: "roneneldan/TinyStories" })}
            <div class="grid grid-cols-2 gap-3">${fieldHTML({ k: "params", l: "Model size", t: "text", v: "50M" })}${fieldHTML({ k: "tokenizer", l: "Tokenizer", t: "select", o: ["bpe", "byte"], v: "bpe" })}
            ${fieldHTML({ k: "max-tokens", l: "Max tokens", t: "text", ph: "e.g. 1B" })}${fieldHTML({ k: "steps", l: "Planned steps", t: "number" })}</div>
          </div>
          <button id="b-check" class="btn btn-primary mt-4 w-full">${icon("check")}Check data</button>
        </div>
        <div class="card card-pad text-xs leading-relaxed text-muted"><div class="h2 mb-2">Formats</div>
          <p><b class="text-fg">Pretraining:</b> .txt .md .jsonl .json .csv files or folders, plus <code class="kbd">hf:repo</code>.</p>
          <p class="mt-2"><b class="text-fg">Fine-tuning:</b> JSONL with <code class="kbd">{"messages":[…]}</code>, <code class="kbd">{"prompt","response"}</code>, <code class="kbd">{"instruction","input","output"}</code> or <code class="kbd">{"text"}</code>.</p>
          <p class="mt-2"><b class="text-fg">Images:</b> a folder with <code class="kbd">metadata.jsonl</code> (<code class="kbd">{"file_name","text"}</code>), <code class="kbd">captions.json</code>, or <code class="kbd">&lt;image&gt;.txt</code>.</p></div>
      </aside>
    </div>`);
  const cd = $("#cd-form", v); wireForm(cd, () => {});
  const load = async () => {
    const items = await api.get("/api/data");
    $("#data-body", v).innerHTML = items.length ? items.map((it) => `<tr>
      <td><button data-prev="${esc(it.path)}" class="flex items-center gap-2 text-left hover:text-white">${icon(it.type === "folder" ? "folder" : "file")}<span class="font-mono text-[13px]">${esc(it.name)}</span></button></td>
      <td><span class="badge">${esc(it.type)}${it.type === "folder" ? ` · ${it.files} files${it.images ? `, ${it.images} images` : ""}` : ""}</span></td>
      <td class="text-right font-mono text-xs text-muted">${fmt.bytes(it.size)}</td>
      <td class="text-right"><div class="flex justify-end gap-1">
        <button class="btn btn-quiet btn-sm" data-use="${esc(it.path)}" data-type="${esc(it.type)}">Use</button>
        <button class="btn btn-quiet btn-sm" data-del="${esc(it.path)}">${icon("trash", "h-3.5 w-3.5")}</button></div></td></tr>`).join("")
      : `<tr><td colspan="4" class="py-10 text-center text-sm text-dim">No data yet.</td></tr>`;
  };
  await load();
  const upload = async (files) => {
    if (!files.length) return;
    const fd = new FormData();
    for (const f of files) fd.append("files", f, f.webkitRelativePath || f.name);
    fd.append("folder", $("#in-folder", v).value.trim());
    const prog = $("#up-prog", v); prog.classList.remove("hidden"); prog.innerHTML = bar(0);
    const xhr = new XMLHttpRequest(); xhr.open("POST", "/api/data/upload");
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) prog.innerHTML = bar(e.loaded / e.total) + `<div class="mt-1 text-xs text-dim">${fmt.bytes(e.loaded)} / ${fmt.bytes(e.total)}</div>`; };
    xhr.onload = () => { prog.classList.add("hidden"); if (xhr.status < 300) { toast(`Uploaded ${files.length} file(s)`); load(); } else toast("Upload failed: " + xhr.responseText, "error"); };
    xhr.send(fd);
  };
  $("#in-files", v).onchange = (e) => upload([...e.target.files]);
  $("#in-dir", v).onchange = (e) => upload([...e.target.files]);
  const drop = $("#drop", v);
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("!border-white"); };
  drop.ondragleave = () => drop.classList.remove("!border-white");
  drop.ondrop = async (e) => {
    e.preventDefault(); drop.classList.remove("!border-white");
    const files = [];
    const walk = async (entry, path = "") => {
      if (entry.isFile) await new Promise((r) => entry.file((f) => { Object.defineProperty(f, "webkitRelativePath", { value: path + f.name }); files.push(f); r(); }));
      else if (entry.isDirectory) { const rd = entry.createReader(); let batch; do { batch = await new Promise((r) => rd.readEntries(r)); for (const en of batch) await walk(en, path + entry.name + "/"); } while (batch.length); }
    };
    const items = [...(e.dataTransfer.items || [])].map((i) => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
    if (items.length) { for (const it of items) await walk(it); } else files.push(...e.dataTransfer.files);
    upload(files);
  };
  v.addEventListener("click", async (e) => {
    const p = e.target.closest("[data-prev]");
    if (p) {
      const d = await api.get("/api/data/preview?path=" + encodeURIComponent(p.dataset.prev));
      $("#preview", v).innerHTML = `<div class="card"><div class="flex items-center justify-between border-b border-line px-5 py-3"><div class="font-mono text-sm text-white">${esc(d.path)}</div><button class="btn btn-quiet btn-sm" id="pv-x">${icon("x", "h-3.5 w-3.5")}</button></div>
        ${d.dir ? `<div class="grid grid-cols-2 gap-1 p-4 font-mono text-xs text-muted sm:grid-cols-3">${d.entries.map((x) => /\.(png|jpe?g|webp)$/i.test(x) ? `<img title="${esc(x)}" src="/api/file?path=${encodeURIComponent(d.path + "/" + x)}" class="aspect-square w-full rounded border border-line object-cover">` : `<div class="truncate">${esc(x)}</div>`).join("")}</div>`
          : `<pre class="term !rounded-none !rounded-b-xl !border-0 max-h-96">${esc(d.lines.join("\n"))}</pre>`}</div>`;
      $("#pv-x", v).onclick = () => ($("#preview", v).innerHTML = "");
    }
    const d = e.target.closest("[data-del]");
    if (d && await confirmBox("Delete " + d.dataset.del + "?", "This removes it from the workspace.", "Delete")) { await api.del("/api/data?path=" + encodeURIComponent(d.dataset.del)); load(); }
    const u = e.target.closest("[data-use]");
    if (u) {
      const t = u.dataset.type, path = u.dataset.use;
      if (t === "folder") go("train/image", { data: path });
      else if (t === "jsonl") go("train/finetune", { data: path });
      else go("train/text", { data: path });
    }
  });
  $("#b-check", v).onclick = async () => {
    const p = readForm(cd);
    if (!p.data && !p.hf) return toast("Add files or a dataset", "error");
    const j = await api.post("/api/jobs", { kind: "check-data", params: p }); go("jobs/" + j.id);
  };
  $("#b-new", v).onclick = () => {
    const m = modal(`<div class="border-b border-line px-5 py-3 h2">New data file</div><div class="space-y-3 p-5">
      <div><label class="label">File name</label><input id="nf-name" class="input font-mono" value="chat.jsonl"></div>
      <div><label class="label">Content</label><textarea id="nf-body" rows="12" class="input font-mono !text-xs" placeholder='{"messages":[{"role":"user","content":"Hi"},{"role":"assistant","content":"Hello!"}]}'></textarea></div></div>
      <div class="flex justify-end gap-2 border-t border-line p-3"><button class="btn btn-ghost" data-close>Cancel</button><button id="nf-save" class="btn btn-primary">Save</button></div>`, { wide: true });
    $("#nf-save", m.el).onclick = async () => {
      try { await api.post("/api/data/text", { name: $("#nf-name", m.el).value, content: $("#nf-body", m.el).value }); m.close(); toast("Saved"); load(); }
      catch (e) { toast(e.message, "error"); }
    };
  };
}

// ───────────────────────────────────────────────────────────── models
async function pageModels(v) {
  const load = async () => {
    const d = await api.get("/api/models");
    const local = d.local;
    const groups = { text: local.filter((m) => m.modality === "text" && !m.checkpoint), image: local.filter((m) => m.modality === "image" && !m.checkpoint) };
    const row = (m) => {
      const acts = [`<button class="btn btn-ghost btn-sm" data-a="chat" data-p="${esc(m.path)}" data-b="${esc(m.base || "")}">${icon(m.modality === "image" ? "image" : "chat", "h-3.5 w-3.5")}${m.modality === "image" ? "Generate" : "Chat"}</button>`];
      if (m.kind === "pretrain-text") acts.push(`<button class="btn btn-quiet btn-sm" data-a="export" data-p="${esc(m.path)}">Export HF</button>`, `<button class="btn btn-quiet btn-sm" data-a="ft" data-p="${esc(m.rel)}">Fine-tune</button>`);
      if (m.kind === "hf-causal") acts.push(`<button class="btn btn-quiet btn-sm" data-a="ft" data-p="${esc(m.rel)}">Fine-tune</button>`, `<button class="btn btn-quiet btn-sm" data-a="gguf" data-p="${esc(m.path)}">GGUF</button>`);
      if (m.kind === "lora-adapter") acts.push(`<button class="btn btn-quiet btn-sm" data-a="merge" data-p="${esc(m.path)}" data-b="${esc(m.base || "")}">Merge</button>`);
      acts.push(`<button class="btn btn-quiet btn-sm" data-a="push" data-p="${esc(m.path)}">Push</button>`, `<button class="btn btn-quiet btn-sm" data-a="del" data-p="${esc(m.path)}">${icon("trash", "h-3.5 w-3.5")}</button>`);
      return `<tr><td><div class="font-mono text-[13px] text-fg">${esc(m.rel)}</div><div class="text-[11px] text-dim">${m.base ? "base: " + esc(m.base) + " · " : ""}${fmt.ago(m.mtime)}</div></td>
        <td><span class="badge">${esc(m.label)}</span></td><td class="text-right font-mono text-xs text-muted">${fmt.bytes(m.size)}</td>
        <td><div class="flex flex-wrap justify-end gap-1">${acts.join("")}</div></td></tr>`;
    };
    const table = (list, empty) => `<div class="card overflow-x-auto"><table class="table"><thead><tr><th>Model</th><th>Kind</th><th class="text-right">Size</th><th></th></tr></thead><tbody>${list.length ? list.map(row).join("") : `<tr><td colspan="4" class="py-8 text-center text-sm text-dim">${empty}</td></tr>`}</tbody></table></div>`;
    $("#m-body", v).innerHTML = `
      <div class="h2 mb-3">Text models</div>${table(groups.text, "Train or fine-tune a text model to see it here.")}
      <div class="h2 mb-3 mt-8">Image models</div>${table(groups.image, "Train a text-to-image model or fine-tune Stable Diffusion.")}
      <div class="mt-8 flex items-center justify-between"><div class="h2">Hugging Face Hub models</div></div>
      <p class="mt-1 text-xs text-dim">Shortcuts for chatting with and fine-tuning Hub models. They download on first use.</p>
      <div class="mt-3 flex gap-2"><input id="hub-id" class="input max-w-md font-mono !text-[13px]" placeholder="org/model-name"><button id="hub-add" class="btn btn-ghost">${icon("plus")}Add</button></div>
      <div class="mt-3 flex flex-wrap gap-2">${d.hub.map((h) => `<div class="flex items-center gap-1 rounded-lg border border-line bg-panel py-1 pl-3 pr-1"><span class="font-mono text-xs">${esc(h.path)}</span>
        <button class="btn btn-quiet btn-sm" data-a="chat" data-p="${esc(h.path)}">${icon("chat", "h-3.5 w-3.5")}</button><button class="btn btn-quiet btn-sm" data-a="ft" data-p="${esc(h.path)}">${icon("tune", "h-3.5 w-3.5")}</button><button class="btn btn-quiet btn-sm" data-a="hubdel" data-p="${esc(h.path)}">${icon("x", "h-3.5 w-3.5")}</button></div>`).join("")}</div>
      ${local.some((m) => m.checkpoint) ? `<details class="mt-8"><summary class="cursor-pointer text-sm text-muted hover:text-white">Checkpoints (${local.filter((m) => m.checkpoint).length})</summary><div class="mt-3">${table(local.filter((m) => m.checkpoint), "")}</div></details>` : ""}`;
    $("#hub-add", v).onclick = async () => { const id = $("#hub-id", v).value.trim(); if (id) { await api.post("/api/models/hub", { id }); load(); } };
  };
  v.innerHTML = page("Models", "Everything in runs/ and exports/: chat with it, export, merge LoRA adapters, push to the Hub.", `<button id="m-refresh" class="btn btn-ghost">${icon("refresh")}Refresh</button>`, `<div id="m-body"></div>`);
  await load();
  $("#m-refresh", v).onclick = load;
  v.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-a]"); if (!b || !b.dataset.p) return;
    const p = b.dataset.p, base = b.dataset.b;
    try {
      switch (b.dataset.a) {
        case "chat": openInChat(p, base); break;
        case "ft": go("train/finetune", { model: p }); break;
        case "export": { const j = await api.post("/api/jobs", { kind: "export-hf", params: { model: p, out: "exports/" + p.split(/[\\/]/).slice(-2, -1)[0] + "-hf" } }); go("jobs/" + j.id); break; }
        case "merge": { const j = await api.post("/api/jobs", { kind: "merge-lora", params: { base, adapter: p, out: "exports/" + p.split(/[\\/]/).slice(-2, -1)[0] + "-merged", dtype: "fp16" } }); go("jobs/" + j.id); break; }
        case "push": S.prefill = { tool: "push", model: p }; go("tools"); break;
        case "gguf": S.prefill = { tool: "gguf", model: p }; go("tools"); break;
        case "hubdel": await api.post("/api/models/hub", { id: p, remove: true }); load(); break;
        case "del": if (await confirmBox("Delete this model folder?", p, "Delete")) { await api.del("/api/models?path=" + encodeURIComponent(p)); toast("Deleted"); load(); } break;
      }
    } catch (err) { toast(err.message, "error"); }
  });
}

// ───────────────────────────────────────────────────────────── tools
function inspectHTML(r) {
  return `<div class="card"><div class="border-b border-line px-5 py-3"><div class="h2">${esc(r.path)}</div><div class="mt-1 flex flex-wrap gap-2"><span class="badge">${esc(r.format)}</span><span class="badge">${r.num_tensors} tensors</span><span class="badge">${fmt.num(r.num_parameters)} params</span><span class="badge">${fmt.bytes(r.bytes_in_memory)} in memory</span>${Object.entries(r.dtypes || {}).map(([k, n]) => `<span class="badge">${esc(k)} × ${n}</span>`).join("")}</div></div>
    ${r.metadata && Object.keys(r.metadata).length ? `<details class="border-b border-line px-5 py-3"><summary class="cursor-pointer text-xs text-muted">Metadata (${Object.keys(r.metadata).length})</summary><pre class="mt-2 max-h-60 overflow-auto font-mono text-[11px] text-muted">${esc(JSON.stringify(r.metadata, null, 2))}</pre></details>` : ""}
    <div class="max-h-[480px] overflow-auto"><table class="table"><thead class="sticky top-0 bg-panel"><tr><th>Tensor</th><th>Shape</th><th>dtype</th></tr></thead><tbody>
    ${(r.tensors || []).slice(0, 2000).map(([n, s, d]) => `<tr><td class="font-mono text-xs">${esc(n)}</td><td class="font-mono text-xs text-muted">[${s.join(", ")}]</td><td class="font-mono text-xs text-dim">${esc(d)}</td></tr>`).join("")}</tbody></table></div></div>`;
}

async function pageTools(v) {
  const pre = S.prefill || {}; S.prefill = null;
  const TOOLS = [
    { id: "convert", t: "Convert weights", i: "swap", d: "Between .pt, .npz, .safetensors and .gguf. GGUF here is tensors + metadata only; for llama.cpp use the GGUF recipe.", kind: "convert",
      f: [{ k: "src", l: "Source file", t: "path", req: true, span: 2 }, { k: "dst", l: "Destination", t: "text", ph: "exports/model.safetensors", req: true, span: 2 },
        { k: "dtype", l: "Cast floats", t: "select", o: ["", "fp32", "fp16", "bf16"] }, { k: "quant", l: "GGUF quant", t: "select", o: ["", "f32", "f16", "bf16", "q8_0", "q4_0", "q4_1", "q5_0", "q5_1"] }] },
    { id: "inspect", t: "Inspect weights", i: "layers", d: "Tensors, shapes, dtypes, parameter count and metadata of any weight file or model folder.", kind: "inspect",
      f: [{ k: "path", l: "File or folder", t: "path", req: true, span: 2 }] },
    { id: "export", t: "Export to Hugging Face", i: "download", d: "Turn a from-scratch pretrain text model into a standard LlamaForCausalLM folder (transformers, vLLM, TGI).", kind: "export-hf",
      f: [{ k: "model", l: "pretrain model folder", t: "model", req: true, span: 2, ph: "runs/my-lm/final" }, { k: "out", l: "Output folder", t: "text", v: "exports/my-lm-hf", req: true, span: 2 }] },
    { id: "merge", t: "Merge LoRA", i: "layers", d: "Merge an adapter into its base (reloads the base in half precision). Needed after QLoRA.", kind: "merge-lora",
      f: [{ k: "base", l: "Base model", t: "model", req: true, span: 2 }, { k: "adapter", l: "Adapter folder", t: "model", req: true, span: 2, ph: "runs/my-finetune/final" },
        { k: "out", l: "Output folder", t: "text", v: "exports/merged", req: true }, { k: "dtype", l: "dtype", t: "select", o: ["bf16", "fp16", "fp32"], v: "fp16", help: "fp16 on GTX 10xx / T4" }] },
    { id: "push", t: "Upload to the Hub", i: "upload", d: "Private by default. Log in once in a terminal with huggingface-cli login; pretrain studio never stores tokens.", kind: "push",
      f: [{ k: "model", l: "Model folder", t: "model", req: true, span: 2 }, { k: "repo", l: "Repo id", t: "text", ph: "your-name/model-name", req: true, span: 2 },
        { k: "hf-format", l: "Also upload the transformers format", t: "toggle" }, { k: "public", l: "Make public", t: "toggle" }] },
    { id: "gguf", t: "GGUF for llama.cpp / Ollama", i: "box", d: "A runnable GGUF needs llama.cpp's converter. This builds the exact commands for your model.", kind: null,
      f: [{ k: "model", l: "HF model folder", t: "model", req: true, span: 2, ph: "exports/my-lm-hf" }, { k: "outtype", l: "Out type", t: "select", o: ["f16", "q8_0", "bf16"], v: "f16" }, { k: "quant", l: "Then quantize", t: "select", o: ["", "Q4_K_M", "Q5_K_M", "Q6_K"] }] },
  ];
  let cur = TOOLS.find((t) => t.id === pre.tool) || TOOLS[0];
  const render = () => {
    $("#tool-nav", v).innerHTML = TOOLS.map((t) => `<button data-t="${t.id}" class="navlink w-full ${t === cur ? "active" : ""}">${icon(t.i)}${t.t}</button>`).join("");
    $("#tool-body", v).innerHTML = `<div class="card card-pad"><div class="flex items-center gap-3"><div class="icon-box">${icon(cur.i)}</div><div class="h2">${cur.t}</div></div><p class="sub mt-3">${esc(cur.d)}</p>
      <div id="tool-form" class="mt-5 grid gap-4 sm:grid-cols-2">${cur.f.map((f) => fieldHTML(f, pre[f.k])).join("")}</div>
      <div class="mt-5 flex gap-2">${cur.kind ? `<button id="tool-run" class="btn btn-primary">${icon("play")}Run</button>` : `<button id="tool-run" class="btn btn-primary">${icon("term")}Build commands</button>`}</div>
      <div id="tool-out" class="mt-5"></div></div>`;
    const tf = $("#tool-form", v); wireForm(tf, () => {});
    $("#tool-run", v).onclick = async () => {
      const p = readForm(tf);
      for (const f of cur.f) if (f.req && !p[f.k]) return toast(`${f.l} is required`, "error");
      if (!cur.kind) {
        const name = p.model.split(/[\\/]/).filter(Boolean).pop();
        const cmds = `# 1. get llama.cpp's converter (once)
git clone https://github.com/ggml-org/llama.cpp
pip install -r llama.cpp/requirements.txt

# 2. convert (run from your workspace: ${S.info?.workspace || ""})
python llama.cpp/convert_hf_to_gguf.py ${p.model} --outfile exports/${name}-${p.outtype.toUpperCase()}.gguf --outtype ${p.outtype}
${p.quant ? `\n# 3. quantize (needs a llama.cpp build: cmake -B build && cmake --build build --config Release)\nllama.cpp/build/bin/llama-quantize exports/${name}-${p.outtype.toUpperCase()}.gguf exports/${name}-${p.quant}.gguf ${p.quant}\n` : ""}
# Models trained with --tokenizer bpe use the GPT-2 pre-tokenizer: if the converter stops with
# "unknown pre-tokenizer", make its get_vocab_base_pre() return "gpt-2". Byte-tokenizer models
# and encoder-decoder models (T5, BART) can't become a runnable GGUF.`;
        $("#tool-out", v).innerHTML = `<div class="relative"><pre class="term max-h-96">${esc(cmds)}</pre><button class="btn btn-ghost btn-sm absolute right-2 top-2" id="cp">${icon("copy", "h-3.5 w-3.5")}</button></div>`;
        $("#cp", v).onclick = () => copyText(cmds);
        return;
      }
      try { const j = await api.post("/api/jobs", { kind: cur.kind, params: p }); go("jobs/" + j.id); } catch (e) { toast(e.message, "error"); }
    };
  };
  const models = await api.get("/api/models");
  v.innerHTML = page("Convert & export", "Weight formats, Hugging Face export, LoRA merging, Hub uploads and GGUF.", "", `
    <datalist id="dl-models">${[...models.local.map((m) => m.rel), ...models.hub.map((m) => m.path)].map((m) => `<option value="${esc(m)}">`).join("")}</datalist>
    <div class="grid gap-6 lg:grid-cols-4"><nav id="tool-nav" class="space-y-1"></nav><div id="tool-body" class="lg:col-span-3"></div></div>`);
  $("#tool-nav", v).onclick = (e) => { const b = e.target.closest("[data-t]"); if (b) { cur = TOOLS.find((t) => t.id === b.dataset.t); render(); } };
  render();
}

// ───────────────────────────────────────────────────────────── settings
async function pageSettings(v) {
  const [s, info] = await Promise.all([api.get("/api/settings"), api.get("/api/info")]);
  v.innerHTML = page("Settings", "Stored in ~/.pretrain-studio/settings.json.", "", `
    <div class="grid gap-6 lg:grid-cols-2">
      <div class="card card-pad space-y-4" id="sf">
        ${fieldHTML({ k: "workspace", l: "Workspace folder", t: "text", v: s.workspace, help: "Data, runs, chats and exports live here. Takes effect after a restart." })}
        ${fieldHTML({ k: "device", l: "Device for chat", t: "text", v: s.device, help: "auto, cuda, cuda:1, mps or cpu" })}
        ${fieldHTML({ k: "max_concurrent_jobs", l: "GPU jobs at once", t: "number", v: s.max_concurrent_jobs, help: "Keep 1 on a single 8 GB GPU; other jobs wait in a queue" })}
        <button id="s-save" class="btn btn-primary">${icon("check")}Save</button>
      </div>
      <div class="card overflow-hidden"><div class="border-b border-line px-5 py-3 h2">Environment</div>
        <table class="table">${Object.entries({ "pretrain studio": info.app, pretrain: info.pretrain, torch: info.torch, CUDA: info.cuda, transformers: info.transformers, peft: info.peft, diffusers: info.diffusers, accelerate: info.accelerate, bitsandbytes: info.bitsandbytes || "not installed (QLoRA, 8-bit AdamW)", Python: info.python, OS: info.os, Workspace: info.workspace })
          .map(([k, x]) => `<tr><td class="text-xs text-dim">${k}</td><td class="font-mono text-xs">${esc(x ?? "not installed")}</td></tr>`).join("")}</table></div>
    </div>`);
  $("#s-save", v).onclick = async () => {
    const p = readForm($("#sf", v));
    const r = await api.put("/api/settings", p);
    toast(r.restart_needed ? "Saved. Restart pretrain studio to switch workspace." : "Saved");
  };
}

// ───────────────────────────────────────────────────────────── mission (AGENTS.md workflow)
async function pageMission(v) {
  const info = await api.get("/api/info"); S.info = info;
  const last = await api.get("/api/gpu/last");
  const M = S.mission || (S.mission = { step: 0, goal: null, data: [], hf: [], params: "", base: "Qwen/Qwen2.5-0.5B-Instruct", check: null, checkJob: null });
  const GOALS = [
    ["text-scratch", "text", "Text model from scratch", "Your own small language model trained on your text.", "text"],
    ["text-finetune", "tune", "Fine-tune a chat model", "Teach an existing model your style, task or knowledge.", "finetune"],
    ["image-scratch", "image", "Text-to-image from scratch", "A diffusion model trained on your captioned images.", "image"],
    ["image-finetune", "wand", "Fine-tune Stable Diffusion", "A LoRA that teaches SD a style or a subject.", "sd"],
  ];
  const STEPS = ["Goal", "Hardware", "Data", "Settings", "Launch"];
  const g = info.gpu, vram = g?.vram ? g.vram / 2 ** 30 : 0;

  const draw = async () => {
    const step = M.step;
    let body = "";
    if (step === 0) body = `<div class="grid gap-3 sm:grid-cols-2">${GOALS.map(([id, i, t, d]) => `<button class="choice ${M.goal === id ? "on" : ""}" data-goal="${id}"><div class="icon-box">${icon(i)}</div><div class="mt-3 font-semibold text-white">${t}</div><div class="mt-1 text-sm text-muted">${d}</div></button>`).join("")}</div>`;
    if (step === 1) {
      const r = last.report;
      body = `<div class="grid gap-3 sm:grid-cols-3">
        <div class="tile"><div class="tile-k">GPU</div><div class="tile-v !text-base">${esc(g?.name || "none: CPU only")}</div></div>
        <div class="tile"><div class="tile-k">VRAM</div><div class="tile-v">${vram ? vram.toFixed(1) + " GB" : "–"}</div></div>
        <div class="tile"><div class="tile-k">RAM · disk free</div><div class="tile-v !text-base">${fmt.bytes(info.ram)} · ${fmt.bytes(info.disk_free)}</div></div></div>
        <div class="mt-4 card card-pad text-sm">${r ? `Benchmark from ${fmt.ago(last.when)}: <span class="font-mono text-white">${(+(r.tflops?.fp16 || r.tflops?.fp32 || 0)).toFixed(1)} TFLOPS</span>, ${r.bandwidth_gbs ? (+r.bandwidth_gbs).toFixed(0) + " GB/s" : ""}. <a href="#/gpu" class="underline">Details</a>`
          : `No benchmark yet. Measure, don't guess: <button id="m-bench" class="btn btn-ghost btn-sm ml-2">${icon("zap", "h-3.5 w-3.5")}Run a quick benchmark</button> <span class="text-dim">(opens in Jobs; come back after)</span>`}</div>`;
    }
    if (step === 2) {
      if (M.goal === "text-scratch") body = `<div id="mf" class="grid gap-4 sm:grid-cols-2">${fieldHTML({ k: "data", l: "Files and folders", t: "paths", v: M.data, span: 2 })}${fieldHTML({ k: "hf", l: "HF datasets", t: "lines", v: M.hf, span: 2, ph: "roneneldan/TinyStories" })}${fieldHTML({ k: "max-tokens", l: "Max tokens", t: "text", v: M.maxTokens, ph: "e.g. 500M" })}</div>
        <div class="mt-4 flex items-center gap-2"><button id="m-check" class="btn btn-ghost">${icon("check")}Count tokens</button><span id="m-check-st" class="text-xs text-dim"></span></div><div id="m-check-out" class="mt-4">${M.check ? dataCheckHTML(M.check) : ""}</div>`;
      else if (M.goal === "text-finetune") body = `<div id="mf" class="grid gap-4 sm:grid-cols-2">${fieldHTML({ k: "model", l: "Base model", t: "model", v: M.base, span: 2, help: "Start from an -Instruct model for a chat model" })}${fieldHTML({ k: "data", l: "Chat / instruction JSONL", t: "paths", v: M.data, span: 2 })}</div>`;
      else body = `<div id="mf" class="grid gap-4 sm:grid-cols-2">${M.goal === "image-finetune" ? fieldHTML({ k: "model", l: "Base pipeline", t: "model", v: "stable-diffusion-v1-5/stable-diffusion-v1-5", span: 2 }) : ""}${fieldHTML({ k: "data", l: "Image folder", t: "path", v: M.data[0] || "", span: 2 })}</div>`;
      body += `<p class="mt-4 text-xs text-dim">Need to upload something? <a href="#/data" class="underline">Open Data</a>; this mission keeps your answers.</p>`;
    }
    if (step === 3) {
      const r = await api.post("/api/advisor", { goal: M.goal, vram_gb: vram, gpu_name: g?.name || "", bf16: !!g?.bf16, backend: g?.backend || (g ? "cuda" : "cpu"), cc: g?.cc || null,
        tokens: M.check?.tokens || null, base_params: guessParams(M.base) });
      M.rec = r;
      body = `<ul class="space-y-2 text-sm text-muted">${r.notes.map((n) => `<li class="flex gap-2">${icon("check", "h-4 w-4 mt-0.5 text-white")}<span>${esc(n)}</span></li>`).join("")}${r.warnings.map((n) => `<li class="flex gap-2 text-white">${icon("alert", "h-4 w-4 mt-0.5")}<span>${esc(n)}</span></li>`).join("")}</ul>
        <div class="mt-5 flex flex-wrap gap-1.5">${Object.entries(r.settings).map(([k, x]) => `<span class="badge !text-fg">${esc(k)} = ${esc(x)}</span>`).join("")}</div>
        <details class="mt-5"><summary class="cursor-pointer text-xs text-muted">If it runs out of memory, apply these in order</summary><ol class="mt-2 list-decimal space-y-1 pl-5 text-xs text-dim">${r.fallbacks.map((f) => `<li class="font-mono">${esc(f)}</li>`).join("")}</ol></details>`;
    }
    if (step === 4) body = `<p class="sub">Everything is filled in. pretrain studio opens the full recipe form with these settings so you can adjust anything, then run the <b class="text-white">smoke test</b> first and the real run after it passes.</p>
      <div class="mt-5 flex gap-2"><button id="m-open" class="btn btn-primary">${icon("play")}Open the recipe</button><button id="m-reset" class="btn btn-ghost">Start over</button></div>`;

    v.innerHTML = page("Mission", "The AGENTS.md workflow, step by step: goal, hardware, data, settings, smoke test, real run.", "", `
      <div class="mb-6 flex flex-wrap items-center gap-2">${STEPS.map((s, i) => `<div class="flex items-center gap-2"><div class="grid h-7 w-7 place-items-center rounded-full border font-mono text-xs ${i < step ? "border-white bg-white text-black" : i === step ? "border-white text-white" : "border-line text-dim"}">${i < step ? "✓" : i + 1}</div><span class="text-sm ${i === step ? "text-white" : "text-dim"}">${s}</span>${i < STEPS.length - 1 ? `<div class="mx-1 h-px w-6 bg-line"></div>` : ""}</div>`).join("")}</div>
      <div class="card card-pad">${body}</div>
      <div class="mt-4 flex justify-between"><button id="m-back" class="btn btn-ghost" ${step === 0 ? "disabled" : ""}>Back</button>${step < 4 ? `<button id="m-next" class="btn btn-primary" ${step === 0 && !M.goal ? "disabled" : ""}>Continue</button>` : ""}</div>`, "max-w-4xl");

    const mf = $("#mf", v); if (mf) wireForm(mf, () => {});
    const save = () => { if (!mf) return; const p = readForm(mf); if (p.data) M.data = [].concat(p.data); if (p.hf) M.hf = p.hf; if (p.model) M.base = p.model; if (p["max-tokens"]) M.maxTokens = p["max-tokens"]; };
    $$("[data-goal]", v).forEach((b) => b.onclick = () => { M.goal = b.dataset.goal; draw(); });
    $("#m-back", v).onclick = () => { save(); M.step--; draw(); };
    const nx = $("#m-next", v); if (nx) nx.onclick = () => { save(); M.step++; draw(); };
    const bb = $("#m-bench", v); if (bb) bb.onclick = async () => { const j = await api.post("/api/jobs", { kind: "gpu", params: { quick: true } }); go("jobs/" + j.id); };
    const mc = $("#m-check", v);
    if (mc) mc.onclick = async () => {
      save();
      if (!M.data.length && !M.hf.length) return toast("Add data first", "error");
      const j = await api.post("/api/jobs", { kind: "check-data", params: { data: M.data, hf: M.hf, "max-tokens": M.maxTokens, params: "1M", tokenizer: "bpe" } });
      $("#m-check-st", v).innerHTML = `<span class="dot-live"></span> counting tokens…`;
      for (;;) { await sleep(1500); const d = await api.get("/api/jobs/" + j.id); if (!["running", "queued"].includes(d.status)) { M.check = d.result; break; } }
      if (M.check) { const r = await api.post("/api/advisor", { goal: "text-scratch", tokens: M.check.tokens }); M.check = { ...M.check }; }
      draw();
    };
    const mo = $("#m-open", v);
    if (mo) mo.onclick = () => {
      const goal = GOALS.find((x) => x[0] === M.goal);
      const pf = { ...M.rec.settings, __advise: true };
      if (M.data.length) pf.data = M.goal.startsWith("image") ? M.data[0] : M.data;
      if (M.hf.length) pf.hf = M.hf;
      if (M.maxTokens) pf["max-tokens"] = M.maxTokens;
      if (M.goal === "text-finetune" || M.goal === "image-finetune") pf.model = M.base && M.goal === "text-finetune" ? M.base : pf.model;
      if (M.goal === "text-scratch") pf.preset = "";
      go("train/" + goal[4], pf);
    };
    const rs = $("#m-reset", v); if (rs) rs.onclick = () => { S.mission = null; pageMission(v); };
  };
  await draw();
}

// ───────────────────────────────────────────────────────────── chat (OpenWebUI-style)
marked.setOptions({ gfm: true, breaks: true });
function renderMD(text) {
  const html = DOMPurify.sanitize(marked.parse(text || ""));
  const d = document.createElement("div"); d.innerHTML = html;
  d.querySelectorAll("pre code").forEach((c) => { try { hljs.highlightElement(c); } catch {} });
  d.querySelectorAll("pre").forEach((p) => { const b = document.createElement("button"); b.className = "btn btn-quiet btn-sm absolute right-2 top-2 opacity-60 hover:opacity-100"; b.dataset.copycode = "1"; b.textContent = "Copy"; p.appendChild(b); });
  return d.innerHTML;
}

async function pageChat(v, cid) {
  const C = { conv: null, list: [], models: null, status: null, streaming: null, params: JSON.parse(localStorage.getItem("ps.params") || "null") || { temperature: 0.7, top_p: 0.95, top_k: 50, max_new_tokens: 512, repetition_penalty: 1.1, mode: "auto", steps: 30, guidance: 6, n: 1, seed: "" } };
  const [models, status, list] = await Promise.all([api.get("/api/models"), api.get("/api/chat/status"), api.get("/api/conversations")]);
  C.models = models; C.status = status; C.list = list;
  const allModels = [...models.local.filter((m) => !m.checkpoint), ...models.hub];
  const open = S.chatOpen; S.chatOpen = null;

  v.innerHTML = `<div class="flex h-full">
    <div id="c-side" class="hidden w-64 shrink-0 flex-col border-r border-line bg-[#0c0c0e] md:flex">
      <div class="p-3"><button id="c-new" class="btn btn-ghost w-full justify-start">${icon("plus")}New chat</button></div>
      <div class="px-3 pb-2"><input id="c-search" class="input !py-1.5 !text-xs" placeholder="Search chats"></div>
      <div id="c-list" class="flex-1 overflow-y-auto px-2 pb-3"></div>
    </div>
    <div class="flex min-w-0 flex-1 flex-col">
      <div class="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        <select id="c-model" class="input !w-auto max-w-[340px] !py-1.5 font-mono !text-xs"><option value="">Select a model…</option>
          ${allModels.length ? `<optgroup label="Your models">${models.local.filter((m) => !m.checkpoint).map((m) => `<option value="${esc(m.path)}" data-base="${esc(m.base || "")}" data-mod="${m.modality}">${esc(m.rel)} · ${esc(m.label)}</option>`).join("")}</optgroup>` : ""}
          <optgroup label="Hugging Face Hub">${models.hub.map((m) => `<option value="${esc(m.path)}" data-mod="text">${esc(m.path)}</option>`).join("")}</optgroup>
          <option value="__custom">Other Hub id or folder…</option></select>
        <select id="c-quant" class="input !w-auto !py-1.5 !text-xs" title="Load precision"><option value="none">half precision</option><option value="8bit">8-bit</option><option value="4bit">4-bit</option></select>
        <button id="c-load" class="btn btn-primary btn-sm">Load</button>
        <button id="c-unload" class="btn btn-quiet btn-sm">Unload</button>
        <span id="c-status" class="min-w-0 flex-1 truncate text-xs text-dim"></span>
        <button id="c-set" class="btn btn-quiet btn-sm">${icon("tune", "h-3.5 w-3.5")}Parameters</button>
      </div>
      <div class="flex min-h-0 flex-1">
        <div class="flex min-w-0 flex-1 flex-col">
          <div id="c-msgs" class="flex-1 overflow-y-auto"></div>
          <div class="px-4 pb-4"><div class="mx-auto max-w-3xl">
            <div class="rounded-2xl border border-line bg-panel p-2 focus-within:border-white/40">
              <textarea id="c-in" rows="1" class="max-h-56 w-full resize-none bg-transparent px-3 py-2 text-[15px] text-fg outline-none placeholder:text-dim" placeholder="Message…"></textarea>
              <div class="flex items-center justify-between px-1"><div class="flex items-center gap-1 text-[11px] text-dim"><span class="kbd">Enter</span> send <span class="kbd ml-1">Shift+Enter</span> new line</div>
                <button id="c-send" class="btn btn-primary btn-icon !rounded-xl" title="Send">${icon("send")}</button></div>
            </div>
            <div class="mt-2 text-center text-[11px] text-dim">Runs locally on your machine. Small models make things up.</div>
          </div></div>
        </div>
        <aside id="c-params" class="hidden w-72 shrink-0 overflow-y-auto border-l border-line bg-[#0c0c0e] p-4"></aside>
      </div>
    </div></div>`;

  const msgs = $("#c-msgs", v), input = $("#c-in", v), sel = $("#c-model", v);
  const modality = () => (C.status?.info?.modality) || sel.selectedOptions[0]?.dataset.mod || "text";

  const newConv = () => ({ id: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())).replace(/[^\w-]/g, ""), title: "New chat", messages: [], system: "", model: C.status?.loaded ? C.status.info.ref : sel.value || null, created: Date.now() / 1000 });
  const saveConv = async () => { if (!C.conv.messages.length) return; await api.put(`/api/conversations/${C.conv.id}`, C.conv); C.list = await api.get("/api/conversations"); drawList(); };

  const drawList = () => {
    const q = $("#c-search", v).value.toLowerCase();
    const items = C.list.filter((c) => !q || c.title.toLowerCase().includes(q));
    const groups = {};
    for (const c of items) { const d = Date.now() / 1000 - c.updated; const g = c.pinned ? "Pinned" : d < 86400 ? "Today" : d < 7 * 86400 ? "This week" : "Older"; (groups[g] = groups[g] || []).push(c); }
    $("#c-list", v).innerHTML = Object.entries(groups).map(([g, cs]) => `<div class="px-2 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wider text-dim">${g}</div>` + cs.map((c) => `
      <div class="group flex items-center rounded-lg ${C.conv?.id === c.id ? "bg-white/[0.07] text-white" : "text-muted hover:bg-white/5 hover:text-fg"}">
        <a href="#/chat/${c.id}" class="min-w-0 flex-1 truncate px-3 py-2 text-sm">${esc(c.title)}</a>
        <button data-pin="${c.id}" class="hidden p-1.5 text-dim hover:text-white group-hover:block" title="Pin">${icon("pin", "h-3.5 w-3.5")}</button>
        <button data-delc="${c.id}" class="hidden p-1.5 pr-2 text-dim hover:text-white group-hover:block" title="Delete">${icon("trash", "h-3.5 w-3.5")}</button></div>`).join("")).join("") || `<div class="px-3 py-6 text-center text-xs text-dim">No chats yet</div>`;
  };

  const msgHTML = (m, i) => {
    if (m.role === "user") return `<div class="group flex justify-end fade-in"><div class="max-w-[85%]"><div class="whitespace-pre-wrap rounded-2xl rounded-br-md bg-raise px-4 py-2.5 text-[15px] leading-7 text-fg">${esc(m.content)}</div>
      <div class="mt-1 flex justify-end gap-1 opacity-0 transition group-hover:opacity-100"><button class="btn btn-quiet btn-sm" data-edit="${i}">${icon("edit", "h-3.5 w-3.5")}</button><button class="btn btn-quiet btn-sm" data-copy="${i}">${icon("copy", "h-3.5 w-3.5")}</button></div></div></div>`;
    const imgs = (m.images || []).map((p) => `<a href="/api/file?path=${encodeURIComponent(p)}" target="_blank"><img src="/api/file?path=${encodeURIComponent(p)}" class="w-full max-w-xs rounded-xl border border-line"></a>`).join("");
    return `<div class="group flex gap-3 fade-in"><div class="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white font-mono text-[9px] font-bold text-black">ps</div>
      <div class="min-w-0 flex-1"><div class="mb-1 flex items-center gap-2 text-xs text-dim"><span class="font-mono">${esc((m.model || "").split(/[\\/]/).slice(-2).join("/"))}</span>${m.stats ? `<span>· ${m.stats.tokens} tok · ${m.stats.tok_per_s} tok/s</span>` : ""}${m.seconds ? `<span>· ${m.seconds}s</span>` : ""}</div>
      ${m.error ? `<div class="rounded-xl border border-white/40 bg-black px-4 py-3 text-sm">${icon("alert", "inline h-4 w-4 mr-1")}${esc(m.error)}</div>` : ""}
      ${imgs ? `<div class="grid grid-cols-2 gap-2 sm:grid-cols-3">${imgs}</div>` : ""}
      <div class="md ${m.streaming ? "caret" : ""}" data-md="${i}">${m.content ? renderMD(m.content) : ""}</div>
      ${!m.streaming ? `<div class="mt-1.5 flex gap-1 opacity-0 transition group-hover:opacity-100"><button class="btn btn-quiet btn-sm" data-copy="${i}">${icon("copy", "h-3.5 w-3.5")}</button><button class="btn btn-quiet btn-sm" data-regen="${i}" title="Regenerate">${icon("regen", "h-3.5 w-3.5")}</button></div>` : ""}
      </div></div>`;
  };

  const drawMsgs = () => {
    const ms = C.conv.messages;
    if (!ms.length) {
      const img = modality() === "image";
      msgs.innerHTML = `<div class="grid h-full place-items-center px-6"><div class="text-center"><div class="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-white font-mono text-sm font-bold text-black">ps</div>
        <div class="mt-5 text-xl font-semibold text-white">${C.status?.loaded ? (img ? "Describe an image" : "How can I help?") : "Load a model to begin"}</div>
        <p class="sub mt-2 max-w-md">${C.status?.loaded ? esc(C.status.info.ref) : "Pick one of your trained models or a Hub model above. Text models stream replies; image models generate pictures."}</p>
        ${C.status?.loaded && !img ? `<div class="mt-6 grid max-w-xl gap-2 sm:grid-cols-2">${["Tell me a short story about a robot", "Explain LoRA in two sentences", "Write a haiku about GPUs", "Give me three names for a cat"].map((s) => `<button class="choice !p-3 text-sm text-muted" data-suggest="${esc(s)}">${esc(s)}</button>`).join("")}</div>` : ""}
        <div class="mx-auto mt-6 max-w-xl text-left"><label class="label">System prompt</label><textarea id="c-sys" rows="2" class="input !text-xs" placeholder="You are a helpful assistant.">${esc(C.conv.system || "")}</textarea></div>
      </div></div>`;
      const sy = $("#c-sys", v); if (sy) sy.oninput = () => (C.conv.system = sy.value);
      return;
    }
    msgs.innerHTML = `<div class="mx-auto max-w-3xl space-y-6 px-4 py-8">${C.conv.system ? `<div class="rounded-xl border border-dashed border-line px-4 py-2 text-xs text-dim"><b>System:</b> ${esc(C.conv.system)}</div>` : ""}${ms.map(msgHTML).join("")}</div>`;
    msgs.scrollTop = msgs.scrollHeight;
  };

  const drawStatus = () => {
    const s = C.status;
    $("#c-status", v).innerHTML = s?.loaded ? `<span class="inline-flex items-center gap-1.5"><span class="h-1.5 w-1.5 rounded-full bg-white"></span><span class="font-mono text-fg">${esc(s.info.ref.split(/[\\/]/).slice(-2).join("/"))}</span> · ${esc(s.kind)} · ${esc(s.info.device)}${s.info.params ? " · " + fmt.num(s.info.params) + " params" : ""}</span>` : "No model loaded";
    input.placeholder = modality() === "image" ? "Describe the image…" : "Message…";
  };

  const drawParams = () => {
    const p = C.params, img = modality() === "image";
    const sl = (k, l, min, max, step) => `<div><div class="mb-1 flex justify-between text-xs"><span class="text-muted">${l}</span><span class="font-mono text-white" id="pv-${k}">${p[k]}</span></div><input type="range" min="${min}" max="${max}" step="${step}" value="${p[k]}" data-p="${k}" class="w-full accent-white"></div>`;
    $("#c-params", v).innerHTML = `<div class="mb-4 flex items-center justify-between"><div class="h2">Parameters</div><button id="cp-x" class="btn btn-quiet btn-icon">${icon("x")}</button></div><div class="space-y-4">
      ${img ? sl("steps", "Sampling steps", 5, 100, 1) + sl("guidance", "Guidance", 1, 15, 0.5) + sl("n", "Images", 1, 8, 1) + `<div><label class="label">Seed</label><input data-p="seed" class="input font-mono" value="${esc(p.seed)}" placeholder="random"></div><div><label class="label">Negative prompt</label><textarea data-p="negative" rows="2" class="input !text-xs">${esc(p.negative || "")}</textarea></div>`
        : sl("temperature", "Temperature", 0, 2, 0.05) + sl("top_p", "Top p", 0.05, 1, 0.05) + sl("top_k", "Top k", 0, 200, 1) + sl("max_new_tokens", "Max new tokens", 16, 4096, 16) + sl("repetition_penalty", "Repetition penalty", 1, 2, 0.05) +
        `<div><label class="label">Prompt format</label><select data-p="mode" class="input">${[["auto", "Auto"], ["chat", "Chat template"], ["transcript", "User/Assistant transcript"], ["completion", "Raw completion"]].map(([a, b]) => `<option value="${a}" ${p.mode === a ? "selected" : ""}>${b}</option>`).join("")}</select><div class="help">Auto: chat template if the model has one, raw completion for models trained from scratch.</div></div>`}
      <div><label class="label">System prompt</label><textarea id="cp-sys" rows="4" class="input !text-xs">${esc(C.conv.system || "")}</textarea></div></div>`;
    $("#c-params", v).oninput = (e) => { const k = e.target.dataset.p; if (k) { p[k] = e.target.type === "range" ? +e.target.value : e.target.value; const pv = $("#pv-" + k, v); if (pv) pv.textContent = p[k]; localStorage.setItem("ps.params", JSON.stringify(p)); } if (e.target.id === "cp-sys") C.conv.system = e.target.value; };
    $("#cp-x", v).onclick = () => $("#c-params", v).classList.add("hidden");
  };

  const loadModel = async (path, base) => {
    if (!path) return toast("Pick a model", "error");
    const btn = $("#c-load", v); btn.disabled = true; btn.textContent = "Loading…";
    $("#c-status", v).innerHTML = `<span class="dot-live"></span> loading ${esc(path)} (first use of a Hub model downloads it)…`;
    try { C.status = await api.post("/api/chat/load", { model: path, base: base || null, quant: $("#c-quant", v).value }); toast("Model loaded in " + C.status.info.load_seconds + "s"); }
    catch (e) { toast(e.message, "error"); C.status = await api.get("/api/chat/status"); }
    btn.disabled = false; btn.textContent = "Load"; drawStatus(); drawParams(); if (!C.conv.messages.length) drawMsgs();
  };

  const send = async (text, regenerateFrom) => {
    if (C.streaming) return;
    if (!C.status?.loaded) return toast("Load a model first", "error");
    if (regenerateFrom == null) { if (!text.trim()) return; C.conv.messages.push({ role: "user", content: text }); }
    if (C.conv.title === "New chat" && C.conv.messages[0]) C.conv.title = C.conv.messages[0].content.slice(0, 48);
    C.conv.model = C.status.info.ref;
    const reply = { role: "assistant", content: "", model: C.status.info.ref, streaming: true };
    C.conv.messages.push(reply); drawMsgs();
    const idx = C.conv.messages.length - 1;
    const p = C.params;
    $("#c-send", v).innerHTML = icon("stop");
    if (modality() === "image") {
      reply.content = ""; reply.streaming = true; drawMsgs();
      const el = $(`[data-md="${idx}"]`, msgs); el.innerHTML = `<span class="text-sm text-dim"><span class="dot-live"></span> generating ${p.n} image(s)…</span>`; el.classList.remove("caret");
      C.streaming = { abort() {} };
      try {
        const prompt = C.conv.messages[idx - 1].content;
        const r = await api.post("/api/chat/image", { prompt, negative: p.negative, n: p.n, steps: p.steps, guidance: p.guidance, seed: p.seed === "" ? null : +p.seed });
        reply.images = r.images; reply.seconds = r.seconds;
      } catch (e) { reply.error = e.message; }
      reply.streaming = false; C.streaming = null; $("#c-send", v).innerHTML = icon("send"); drawMsgs(); saveConv(); return;
    }
    const ctrl = new AbortController(); const rid = Math.random().toString(36).slice(2);
    C.streaming = { abort: () => { api.post("/api/chat/stop", { id: rid }).catch(() => {}); ctrl.abort(); } };
    const history = C.conv.messages.slice(0, idx).filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content }));
    let lastPaint = 0;
    try {
      const r = await fetch("/api/chat/stream", { method: "POST", headers: { "content-type": "application/json" }, signal: ctrl.signal,
        body: JSON.stringify({ request_id: rid, messages: history, system: C.conv.system || "", params: p }) });
      const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = "";
      for (;;) {
        const { value, done } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl; while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl); buf = buf.slice(nl + 1); if (!line.trim()) continue;
          const ev = JSON.parse(line);
          if (ev.delta) reply.content += ev.delta;
          if (ev.error) reply.error = ev.error;
          if (ev.done) reply.stats = ev;
        }
        const now = performance.now();
        if (now - lastPaint > 50) { lastPaint = now; const el = $(`[data-md="${idx}"]`, msgs); if (el) { el.innerHTML = renderMD(reply.content); const stick = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 120; if (stick) msgs.scrollTop = msgs.scrollHeight; } }
      }
    } catch (e) { if (e.name !== "AbortError") reply.error = e.message; }
    reply.streaming = false; C.streaming = null; $("#c-send", v).innerHTML = icon("send");
    drawMsgs(); saveConv();
  };

  // wire up
  C.conv = newConv();
  if (cid) { try { C.conv = await api.get(`/api/conversations/${cid}`); } catch { toast("Chat not found", "error"); } }
  if (C.status?.loaded) { const o = [...sel.options].find((o) => o.value === C.status.info.ref || o.value.endsWith(C.status.info.ref)); if (o) sel.value = o.value; }
  drawList(); drawStatus(); drawMsgs(); drawParams();
  if (open) {
    let o = [...sel.options].find((x) => x.value === open.model);
    if (!o) { o = new Option(open.model, open.model); sel.add(o, 1); }
    sel.value = open.model; loadModel(open.model, open.base || o.dataset.base);
  }

  sel.onchange = () => {
    if (sel.value === "__custom") {
      const m = modal(`<div class="border-b border-line px-5 py-3 h2">Load a model</div><div class="space-y-3 p-5"><div><label class="label">Hub id or folder</label><input id="cm-id" class="input font-mono" placeholder="Qwen/Qwen2.5-1.5B-Instruct"></div>
        <div><label class="label">Base model (only for LoRA adapters)</label><input id="cm-base" class="input font-mono" placeholder="optional"></div></div>
        <div class="flex justify-end gap-2 border-t border-line p-3"><button class="btn btn-ghost" data-close>Cancel</button><button id="cm-ok" class="btn btn-primary">Load</button></div>`);
      $("#cm-ok", m.el).onclick = () => { const id = $("#cm-id", m.el).value.trim(), b = $("#cm-base", m.el).value.trim(); m.close(); if (id) { const o = new Option(id, id); o.dataset.base = b; sel.add(o, 1); sel.value = id; loadModel(id, b); } };
      return;
    }
    drawParams(); drawStatus();
  };
  $("#c-load", v).onclick = () => loadModel(sel.value, sel.selectedOptions[0]?.dataset.base);
  $("#c-unload", v).onclick = async () => { C.status = await api.post("/api/chat/unload"); drawStatus(); toast("Unloaded; GPU memory freed"); };
  $("#c-set", v).onclick = () => { drawParams(); $("#c-params", v).classList.toggle("hidden"); };
  $("#c-new", v).onclick = () => { if (location.hash !== "#/chat") go("chat"); else { C.conv = newConv(); drawMsgs(); drawList(); } };
  $("#c-search", v).oninput = drawList;
  $("#c-list", v).onclick = async (e) => {
    const d = e.target.closest("[data-delc]"); if (d) { await api.del(`/api/conversations/${d.dataset.delc}`); C.list = C.list.filter((c) => c.id !== d.dataset.delc); if (C.conv.id === d.dataset.delc) { C.conv = newConv(); drawMsgs(); } drawList(); }
    const p = e.target.closest("[data-pin]"); if (p) { const c = await api.get(`/api/conversations/${p.dataset.pin}`); c.pinned = !c.pinned; await api.put(`/api/conversations/${c.id}`, c); C.list = await api.get("/api/conversations"); drawList(); }
  };
  const autosize = () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 224) + "px"; };
  input.oninput = autosize;
  input.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); const t = input.value; input.value = ""; autosize(); send(t); } };
  $("#c-send", v).onclick = () => { if (C.streaming) return C.streaming.abort(); const t = input.value; input.value = ""; autosize(); send(t); };
  msgs.addEventListener("click", (e) => {
    const s = e.target.closest("[data-suggest]"); if (s) send(s.dataset.suggest);
    const c = e.target.closest("[data-copy]"); if (c) copyText(C.conv.messages[+c.dataset.copy].content);
    const cc = e.target.closest("[data-copycode]"); if (cc) { const code = cc.parentElement.querySelector("code"); copyText(code ? code.innerText : ""); }
    const r = e.target.closest("[data-regen]"); if (r && !C.streaming) { C.conv.messages.splice(+r.dataset.regen); send("", true); }
    const ed = e.target.closest("[data-edit]"); if (ed && !C.streaming) { const i = +ed.dataset.edit; input.value = C.conv.messages[i].content; C.conv.messages.splice(i); drawMsgs(); autosize(); input.focus(); }
  });
  input.focus();
  return () => { if (C.streaming) C.streaming.abort(); };
}

// ───────────────────────────────────────────────────────────── boot
window.go = go;
$("#menu-btn").innerHTML = icon("menu", "h-5 w-5");
$("#menu-btn").onclick = () => { $("#sidebar").classList.remove("-translate-x-full"); $("#backdrop").classList.remove("hidden"); };
$("#backdrop").onclick = closeSidebar;
window.addEventListener("hashchange", route);
(async () => {
  renderNav(); renderStats(); route(); poll();
  api.get("/api/info").then((i) => { S.info = i; renderStats(); }).catch(() => {});
})();
