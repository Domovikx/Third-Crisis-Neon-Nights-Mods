/**
 * ui_preview.mts — генерирует превью страницы языка из единого спека.
 *
 *   node scripts/ui_preview.mts            # JSON-мост + tmp/lang-page-preview/index.html
 *   node scripts/ui_preview.mts --json     # только JSON для C#
 *
 * Источник — `config/ui-language-page.mts`; руками HTML не правим.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

import { UI_LANGUAGE_PAGE as P } from "../config/ui-language-page.mts";

export const ROOT = resolve(import.meta.dirname, "..");
export const JSON_PATH = join(ROOT, "config", "ui-language-page.json");
export const HTML_PATH = join(ROOT, "tmp", "lang-page-preview", "index.html");

/** JSON-мост для C#: те же данные, без типов и комментариев. */
export function writeJson(): string {
  mkdirSync(dirname(JSON_PATH), { recursive: true });
  writeFileSync(JSON_PATH, `${JSON.stringify(P, null, 2)}\n`);
  return JSON_PATH;
}

/** HTML-превью (design-time), рендерится из того же спека. */
export function writeHtml(): string {
  const spec = JSON.stringify(P);
  const css = `
  :root {
    --backdrop:${P.colors.backdrop}; --surface:${P.colors.surface}; --plate:${P.colors.plate};
    --plate-hover:${P.colors.plateHover}; --plate-active:${P.colors.plateActive}; --ink:${P.colors.ink};
    --text:${P.colors.text}; --muted:${P.colors.muted}; --line:${P.colors.line};
    --pink:${P.colors.pink}; --pink-strong:${P.colors.pinkStrong}; --cyan:${P.colors.cyan};
    --disabled:${P.colors.disabledPlate}; --disabled-ink:${P.colors.disabledInk}; --code:${P.colors.code};
    --w:${P.sizes.sheetWidth}px; --r:${P.sizes.sheetRadius}px; --padx:${P.sizes.sheetPaddingX}px;
    --tile-h:${P.sizes.tileHeight}px; --tile-gap:${P.sizes.tileGap}px; --tile-r:${P.sizes.tileRadius}px;
    --tile-name:${P.sizes.tileNameSize}px; --tile-tag:${P.sizes.tileTagSize}px; --bar:${P.sizes.selectedBar}px;
  }
  * { box-sizing:border-box; }
  body { margin:0; min-height:100vh; background:
      radial-gradient(1100px 700px at 25% 15%, #2a1640 0%, transparent 60%),
      radial-gradient(900px 600px at 80% 85%, #0d2a3d 0%, transparent 60%),
      linear-gradient(160deg, #0d0a14, #06070b 70%);
    color:var(--text); font-family:Rubik, system-ui, sans-serif; overflow:hidden; }
  .dim { position:fixed; inset:0; background:var(--backdrop); }
  .wrap { position:relative; min-height:100vh; display:grid; place-items:center; padding:24px; }
  .sheet { width:min(var(--w),92vw); max-height:88vh; overflow-y:auto; overscroll-behavior:contain;
    background:var(--surface); border:1px solid var(--line); border-radius:var(--r);
    box-shadow:0 24px 80px rgba(0,0,0,.55); padding:${P.sizes.sheetPaddingTop}px var(--padx) ${P.sizes.sheetPaddingBottom}px; }
  .top { display:flex; align-items:center; justify-content:space-between; gap:16px; }
  .eyebrow { font-size:12px; font-weight:600; letter-spacing:.16em; text-transform:uppercase; color:var(--muted); }
  .topright { display:flex; align-items:center; gap:8px; }
  .iconbtn { width:${P.sizes.closeSize}px; height:${P.sizes.closeSize}px; display:grid; place-items:center;
    border-radius:2px; border:1px solid rgba(234,242,255,.14); background:transparent; color:var(--text);
    cursor:pointer; font-size:20px; line-height:1; }
  .iconbtn.is-done { background:var(--pink); border-color:var(--pink); color:var(--ink); }
  .iconbtn:hover { background:#161c28; } .iconbtn:focus-visible { outline:2px solid var(--cyan); outline-offset:2px; }
  h1 { font-size:clamp(26px,2.6vw,${P.sizes.titleSize}px); font-weight:600; line-height:1.15; margin:10px 0 6px; }
  .sub { font-size:${P.sizes.subtitleSize}px; color:var(--muted); margin:0 0 18px; }
  .grid { display:flex; flex-wrap:wrap; gap:var(--tile-gap); justify-content:center; }
  .tile { position:relative; width:calc((100% - ${(P.sizes.columns - 1) * P.sizes.tileGap}px)/${P.sizes.columns});
    min-width:190px; height:var(--tile-h); flex:0 0 auto; display:flex; align-items:center; justify-content:space-between;
    gap:12px; background:var(--plate); color:var(--ink); border:1px solid rgba(11,14,22,.45);
    border-radius:var(--tile-r); padding:0 ${P.sizes.tilePadX}px; cursor:pointer; text-align:left;
    font:inherit; }
  .tile:hover { background:var(--plate-hover); } .tile:active { background:var(--plate-active); }
  .tile:focus-visible { outline:2px solid var(--cyan); outline-offset:3px; }
  .tile .name { font-size:var(--tile-name); font-weight:${P.sizes.tileNameWeightLatin}; white-space:nowrap; overflow:hidden; }
  .tile[lang="zh"] .name, .tile[lang="ja"] .name, .tile[lang="ko"] .name { font-weight:${P.sizes.tileNameWeightCjk}; }
  .tile .tag { font-size:var(--tile-tag); font-weight:500; color:var(--code); letter-spacing:.12em; min-width:22px; text-align:right; }
  .tile[aria-checked="true"]::before { content:""; position:absolute; left:0; top:0; bottom:0; width:var(--bar); background:var(--pink); }
  .tile[aria-checked="true"] .name { color:var(--pink-strong); }
  .tile[aria-checked="true"] .tag { color:var(--pink-strong); }
  .fill { width:calc((100% - ${(P.sizes.columns - 1) * P.sizes.tileGap}px)/${P.sizes.columns}); min-width:190px; height:0; }
  .footer { border-top:1px solid var(--line); margin-top:18px; padding-top:14px;
    display:flex; align-items:center; justify-content:space-between; gap:16px; flex-wrap:wrap; }
  .actions { display:flex; gap:20px; align-items:center; flex-wrap:wrap; }
  .actions > * { padding:0 4px; min-height:44px; }
  .linkbtn { min-height:44px; padding:0 4px; background:none; border:0; color:#a6aec2; font:inherit;
    font-size:15px; font-weight:500; cursor:pointer; }
  .linkbtn:hover { color:var(--cyan); } .linkbtn:focus-visible { outline:2px solid var(--cyan); outline-offset:3px; }
  .primary { min-width:${P.sizes.actionMinWidth}px; height:${P.sizes.actionHeight}px; padding:0 24px; border:0;
    border-radius:2px; background:var(--pink); color:var(--ink); font:inherit; font-size:16px; font-weight:600; cursor:pointer; }
  .primary:hover { background:#ff57a0; } .primary:active { background:#e01f76; }
  .primary:focus-visible { outline:2px solid var(--cyan); outline-offset:3px; }
  .thanks { color:var(--muted); font-size:13px; margin:10px 0 0; }
  .bottom { display:flex; align-items:center; justify-content:space-between; gap:16px; margin-top:8px; flex-wrap:wrap; }
  .qabtn { min-height:44px; padding:0 4px; border-radius:4px; border:0; background:transparent;
    color:#a6aec2; font:inherit; font-size:15px; font-weight:500; cursor:pointer; }
  .qabtn:hover { color:var(--cyan); }
  .qabtn[aria-checked="true"] { color:var(--ink); background:var(--pink); }
  .qabtn:focus-visible { outline:2px solid var(--cyan); outline-offset:3px; }
  .hotkey { color:var(--muted); font-size:12px; }
  .sr { position:absolute; width:1px; height:1px; overflow:hidden; clip:rect(0 0 0 0); }
  @media (prefers-reduced-motion: reduce) { * { transition:none !important; } }
  @media (max-width: 1000px) {
    .tile, .fill { width:calc((100% - ${(3 - 1) * P.sizes.tileGap}px)/3); }
  }
  @media (max-width: 720px) {
    .tile, .fill { width:calc((100% - ${P.sizes.tileGap}px)/2); }
    .footer, .bottom { flex-direction:column; align-items:flex-start; }
  }`;

  const html = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>TCNN · страница языка (превью из спека)</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Rubik:wght@400;500;600;700&family=Noto+Sans+SC:wght@400;500&family=Noto+Sans+JP:wght@400;500&family=Noto+Sans+KR:wght@400;500&display=swap" rel="stylesheet" />
<style>${css}</style>
</head>
<body>
<div class="dim"></div>
<div class="wrap">
  <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="title">
    <div class="top">
      <div class="eyebrow" id="eyebrow"></div>
      <button class="iconbtn" id="close" aria-label="Закрыть (Esc)">×</button>
    </div>
    <h1 id="title"></h1>
    <p class="sub" id="subtitle"></p>
    <div class="grid" role="radiogroup" aria-labelledby="title" id="grid"></div>
    <div class="footer">
      <div class="actions">
        <button class="qabtn" id="qa" role="switch" aria-checked="false" title="Пишет qa_log.txt для отчёта об ошибке"></button>
        <span id="actions"></span>
      </div>
    </div>
    <p class="thanks" id="thanks"></p>
    <div class="sr" aria-live="polite" id="live"></div>
  </section>
</div>
<script>
const SPEC = ${spec};
const lang = "ru";
const S = SPEC.strings[lang] || SPEC.strings.en;
document.documentElement.lang = lang;
document.getElementById("eyebrow").textContent = S.eyebrow;
document.getElementById("title").textContent = S.title;
document.getElementById("subtitle").textContent = S.subtitle;
document.getElementById("thanks").textContent = S.thanks;
document.getElementById("qa").textContent = S.qa;

const actions = document.getElementById("actions");
for (const a of SPEC.actions) {
  const b = document.createElement("button");
  b.className = "linkbtn";
  b.textContent = S[a.labelKey];
  b.onclick = () => window.open(a.url, "_blank", "noopener");
  actions.appendChild(b);
}

const grid = document.getElementById("grid");
const live = document.getElementById("live");
const tiles = SPEC.languages.map((l) => {
  const el = document.createElement("button");
  el.type = "button"; el.className = "tile"; el.setAttribute("role", "radio");
  el.setAttribute("lang", l.code); el.setAttribute("aria-checked", "false");
  el.dataset.code = l.code;
  el.innerHTML = '<span class="name"></span><span class="tag"></span>';
  el.querySelector(".name").textContent = l.name;
  el.querySelector(".tag").textContent = l.tag;
  const scale = SPEC.sizes.cjkScale[l.code];
  if (scale) el.querySelector(".name").style.fontSize = (SPEC.sizes.tileNameSize * scale).toFixed(1) + "px";
  el.addEventListener("click", () => select(l.code, el));
  el.addEventListener("keydown", (e) => onKey(e, el));
  grid.appendChild(el);
  return el;
});
const fill = document.createElement("div"); fill.className = "fill"; fill.setAttribute("aria-hidden", "true"); grid.appendChild(fill);

const initial = "ru";
let changed = false;
function updateDone() {
  const b = document.getElementById("close");
  b.textContent = changed ? "✓" : "×";
  b.setAttribute("aria-label", changed ? S.done : S.close);
  b.classList.toggle("is-done", changed);
}
function select(code, el) {
  for (const t of tiles) { const on = t === el; t.setAttribute("aria-checked", String(on)); t.tabIndex = on ? 0 : -1; }
  live.textContent = S.title + ": " + el.querySelector(".name").textContent;
  changed = code !== initial;
  updateDone();
}
function onKey(e, el) {
  const list = tiles;
  const i = list.indexOf(el);
  let next = null;
  if (e.key === "ArrowRight" || e.key === "ArrowDown") next = list[(i + 1) % list.length];
  if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = list[(i - 1 + list.length) % list.length];
  if (e.key === "Home") next = list[0];
  if (e.key === "End") next = list[list.length - 1];
  if (next) { e.preventDefault(); next.focus(); select(next.dataset.code, next); }
}
select("ru", tiles.find((t) => t.dataset.code === "ru"));
document.getElementById("close").onclick = () => {};
document.getElementById("qa").onclick = function () {
  const on = this.getAttribute("aria-checked") === "true";
  this.setAttribute("aria-checked", String(!on));
  this.textContent = on ? S.qa : S.qaOn;
};
</script>
</body>
</html>
`;
  mkdirSync(dirname(HTML_PATH), { recursive: true });
  writeFileSync(HTML_PATH, html);
  return HTML_PATH;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const jsonOnly = process.argv.includes("--json");
  console.log("json:", writeJson());
  if (!jsonOnly) console.log("html:", writeHtml());
}
