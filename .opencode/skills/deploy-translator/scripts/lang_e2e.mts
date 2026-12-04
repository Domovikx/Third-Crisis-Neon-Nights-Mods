/**
 * lang_e2e.mts — живой e2e переключения языков TCNN (10 языков + en).
 *
 * Зачем: доказать в РЕАЛЬНОЙ игре, что каждый язык поднимается и переводит
 * интерфейс, а не только «словарь собрался». Проверки читаются из лога мода
 * (`mods/NeonTranslatorDX/NeonTranslatorDX.log`) по байтовому offset; скриншот
 * клиентской области — DPI-aware (`shot_screen.ps1` рядом).
 *
 * Режимы:
 *   (по умолчанию)  отдельный запуск игры на каждый язык:
 *                   ru, zh, es, pt, de, ja, fr, pl, ko, it + контрольный en.
 *   --switcher      один запуск: открыть страницу языка и кликнуть плитки
 *                   всех языков (проверяет сам переключатель, НЕ меню игры).
 *   --langs a,b     подмножество языков (например, `--langs ru,de`).
 *   --no-shot       без скриншотов.
 *
 * Почему для UI нужен рестарт: страница языка меняет наш словарь/страницу
 * мгновенно, но игровое меню остаётся на прежнем языке до перезапуска
 * (страница сама это пишет, ✓ вызывает RestartGame).
 *
 * Запуск (игра должна быть закрыта):
 *   node .opencode/skills/deploy-translator/scripts/lang_e2e.mts
 *   node .opencode/skills/deploy-translator/scripts/lang_e2e.mts --langs ru,de --no-shot
 *   node .opencode/skills/deploy-translator/scripts/lang_e2e.mts --switcher
 *
 * Побочные эффекты: пишет `active_lang.txt` ПЕРЕД запуском и возвращает
 * исходное значение в finally; пишет скриншоты/отчёт в `tmp/e2e/`; лог игры
 * только читает. Ничего в установку не копирует.
 */
import { spawn, spawnSync } from "node:child_process";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import process from "node:process";

import { UI_LANGUAGE_PAGE } from "../../../../config/ui-language-page.mts";
import { REPO_ROOT } from "../../../../scripts/languages.mts";
import { findGameDir } from "../../../../scripts/game_dir.mts";

const GAME_EXE = "Third Crisis Neon Nights.exe";
const MOD_FOLDER = "NeonTranslatorDX";
const MODS_FOLDER = "mods";
const LOG_NAME = "NeonTranslatorDX.log";
const ACTIVE_LANG = "active_lang.txt";

/** Языки по умолчанию: 10 переведённых + контрольный en. */
export const DEFAULT_LANGS = ["ru", "zh", "es", "pt", "de", "ja", "fr", "pl", "ko", "it", "en"];

/** Все коды страницы языка (для `Switcher: ready`). */
const ALL_PAGE_LANGS = UI_LANGUAGE_PAGE.languages.map((l) => l.code);

/** Подписи главного меню, которые обязаны быть переведены. */
const MENU_LABELS = ["New Game", "Options", "Exit"];

/** Жёсткие маркеры ошибок рантайма (после белого списка строк). */
const ERROR_PATTERNS: RegExp[] = [
  /^ERROR:/,
  /^Switcher error:/,
  /^Switcher discover error:/,
  /^Page build error:/,
  /^Page pick error:/,
  /^Page rebuild error:/,
  /^SetLanguage error:/,
  /^ForceEn error/,
  /^Font: register error/,
  /^Font: error -/,
  /^Fonts: .* unavailable - /,
  /^Fonts: .* failed - /,
  /^Fonts: unrenderable /,
  /^Font: preload chain .* unrenderable:/,
  /^Font: preload chain .* = False/,
];

/** Белый список безобидных строк (типографика, не дефект). */
const ERROR_WHITELIST = ["Overflow:", "Fit: shrunk"];

interface Cli {
  langs: string[];
  shot: boolean;
  switcher: boolean;
  help: boolean;
}

export function parseArgs(argv: string[]): Cli {
  const out: Cli = { langs: [...DEFAULT_LANGS], shot: true, switcher: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--langs") {
      const raw = argv[++i];
      if (!raw) throw new Error("--langs требует список кодов, например ru,de");
      const list = raw
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      for (const code of list) {
        if (!ALL_PAGE_LANGS.includes(code)) {
          throw new Error(`неизвестный язык "${code}" (есть: ${ALL_PAGE_LANGS.join(",")})`);
        }
      }
      out.langs = [...new Set(list)];
    } else if (arg === "--no-shot") out.shot = false;
    else if (arg === "--switcher") out.switcher = true;
    else if (arg === "--help" || arg === "-h") out.help = true;
    else throw new Error(`неизвестная опция: ${arg}`);
  }
  return out;
}

interface Oracle {
  count: number;
  labels: Map<string, string>;
  error?: string;
}

/**
 * Офлайн-оракул по УСТАНОВЛЕННОМУ `patch_<lang>.dat`, ровно как TranslationLoader:
 * ключ регистронезависимый; побеждает ПЕРВЫЙ не-копийный вариант (значение,
 * совпавшее с ключом, ключ не занимает; повтор с другим регистром не перетирает
 * уже найденный перевод). Поэтому ru "Options" -> "НАСТРОЙКИ" (раньше OPTIONS).
 */
export function loadOracle(datPath: string): Oracle {
  const labels = new Map<string, string>();
  if (!existsSync(datPath)) return { count: 0, labels, error: `нет файла ${datPath}` };
  const text = readFileSync(datPath, "utf8");
  for (const line of text.split(/\r?\n/)) {
    if (!line) continue;
    let o: { t?: string; x?: string; r?: string; rt?: string };
    try {
      o = JSON.parse(line) as typeof o;
    } catch {
      continue; // битая строка — рантайм её тоже пропускает
    }
    const key = o.t;
    if (!key) continue;
    const best = o.rt || o.x || o.r || o.t || "";
    if (!best || best === key) continue; // копия оригинала ключ не занимает
    const lower = key.toLowerCase();
    const existing = labels.get(lower);
    // В C# словарь регистронезависим: если ключ уже есть и его значение не
    // равно тексту нового ключа — запись НЕ перетирается (первый победил).
    if (existing === undefined || existing === key) labels.set(lower, best);
  }
  return { count: labels.size, labels };
}

interface PsResult {
  status: number;
  out: string;
}

function runPs(script: string, args: string[]): PsResult {
  const res = spawnSync(
    "powershell.exe",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, ...args],
    { encoding: "utf8", windowsHide: true },
  );
  return { status: res.status ?? -1, out: `${res.stdout ?? ""}${res.stderr ?? ""}`.trim() };
}

interface WindowInfo {
  pid: number;
  width: number;
  height: number;
  left: number;
  top: number;
}

function windowInfo(script: string, pid: number): WindowInfo | null {
  const r = runPs(script, ["-Action", "info", "-ProcessId", String(pid)]);
  if (!r.out.includes("CLIENT")) return null;
  const pidMatch = /^PID (\d+)$/m.exec(r.out);
  const m = /^CLIENT (\d+) (\d+) (-?\d+) (-?\d+)$/m.exec(r.out);
  if (!m) return null;
  return {
    pid: pidMatch ? Number(pidMatch[1]) : pid,
    width: Number(m[1]),
    height: Number(m[2]),
    left: Number(m[3]),
    top: Number(m[4]),
  };
}

function sleep(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function readDelta(path: string, offset: number): string {
  try {
    const size = statSync(path).size;
    if (size <= offset) return "";
    const len = size - offset;
    const fd = openSync(path, "r");
    const buf = Buffer.alloc(len);
    readSync(fd, buf, 0, len, offset);
    closeSync(fd);
    return buf.toString("utf8");
  } catch {
    return "";
  }
}

interface WaitResult {
  ok: boolean;
  delta: string;
}

function waitLog(path: string, offset: number, re: RegExp, timeoutMs: number): WaitResult {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const delta = readDelta(path, offset);
    if (re.test(delta)) return { ok: true, delta };
    if (Date.now() >= deadline) return { ok: false, delta };
    sleep(400);
  }
}

interface Check {
  name: string;
  ok: boolean;
  detail: string;
}

interface LangResult {
  lang: string;
  pass: boolean;
  checks: Check[];
  seconds: number;
  screenshot?: string;
}

interface StepResult {
  code: string;
  pass: boolean;
  checks: Check[];
  screenshot?: string;
}

function check(list: Check[], name: string, ok: boolean, detail = ""): void {
  list.push({ name, ok, detail });
}

/** Разбор PNG без зависимостей: сигнатура, ширина/высота, размер файла. */
function pngInfo(path: string): { width: number; height: number; bytes: number } | null {
  try {
    const st = statSync(path);
    const buf = Buffer.alloc(24);
    const fd = openSync(path, "r");
    readSync(fd, buf, 0, 24, 0);
    closeSync(fd);
    const sig = "89504e470d0a1a0a";
    if (buf.subarray(0, 8).toString("hex") !== sig) return null;
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), bytes: st.size };
  } catch {
    return null;
  }
}

function shot(
  script: string,
  out: string,
  pid: number,
): {
  path: string;
  width: number;
  height: number;
  bytes: number;
  colors: number;
  mean: number;
} | null {
  const r = runPs(script, ["-Out", out, "-ProcessId", String(pid)]);
  if (r.status !== 0) return null;
  const m = /(\d+)x(\d+) colors=(\d+) mean=(\d+)/.exec(r.out);
  const info = pngInfo(out);
  if (!m || !info) return null;
  return {
    path: out,
    width: info.width,
    height: info.height,
    bytes: info.bytes,
    colors: Number(m[3]),
    mean: Number(m[4]),
  };
}

/** Геометрия страницы языка повторяет NeonLanguagePage.BuildPage (clamp-формулы). */
function pageGeometry(w: number, h: number) {
  const S = UI_LANGUAGE_PAGE.sizes;
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const padX = clamp(w * 0.03, 20, 48);
  const padTop = clamp(h * 0.02, 16, 28);
  const padBottom = clamp(h * 0.024, 16, 26);
  const contentW = Math.min(S.sheetWidth, w - 2 * padX);
  const contentX = (w - contentW) * 0.5;
  const titleSize = clamp(w * 0.025, 32, S.titleSize);
  const subSize = clamp(w * 0.0105, 15, S.subtitleSize);
  const tileH = clamp(h * 0.082, S.tileHeight * 0.86, S.tileHeight);
  const gap = S.tileGap;
  const cols = S.columns;
  const tileW = (contentW - (cols - 1) * gap) / cols;
  const rows = Math.ceil(UI_LANGUAGE_PAGE.languages.length / cols);
  const gridH = rows * tileH + (rows - 1) * gap;
  const titleH = Math.ceil(titleSize * 1.12);
  const subH = Math.ceil(subSize * 1.4);
  const subMargin = clamp(h * 0.024, 18, 28);
  const footerMargin = clamp(h * 0.026, 18, 28);
  const footerPadTop = 16;
  const actionsH = 44;
  const thanksMargin = 14;
  const thanksSize = clamp(w * 0.009, 12, S.thanksSize);
  const thanksH = Math.ceil(thanksSize * 1.4);
  const blockH =
    titleH +
    10 +
    subH +
    subMargin +
    gridH +
    footerMargin +
    1 +
    footerPadTop +
    actionsH +
    thanksMargin +
    thanksH;
  const areaTop = padTop + S.closeSize;
  const areaH = h - areaTop - padBottom;
  let y = areaTop + Math.max(0, (areaH - blockH) * 0.5);
  y += titleH + 10;
  y += subH + subMargin;
  return { contentX, tileW, tileH, gap, cols, gridTop: y };
}

function tileCenter(w: number, h: number, index: number): { x: number; y: number } {
  const g = pageGeometry(w, h);
  const row = Math.floor(index / g.cols);
  const col = index % g.cols;
  return {
    x: g.contentX + col * (g.tileW + g.gap) + g.tileW / 2,
    y: g.gridTop + row * (g.tileH + g.gap) + g.tileH / 2,
  };
}

function chipCenter(w: number, h: number): { x: number; y: number } {
  // NeonLanguageSwitcher: margin 24, MiniW 60, MiniH 34, anchor (1,0), pivot (1,0).
  return { x: w - 24 - 60 / 2, y: h - 24 - 34 / 2 };
}

function errorLines(delta: string): string[] {
  const out: string[] = [];
  for (const line of delta.split(/\r?\n/)) {
    if (!line) continue;
    if (ERROR_WHITELIST.some((w) => line.includes(w))) continue;
    if (ERROR_PATTERNS.some((re) => re.test(line))) {
      out.push(line.length > 220 ? `${line.slice(0, 220)}…` : line);
      if (out.length >= 8) break;
    }
  }
  return out;
}

function populateMap(delta: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const line of delta.split(/\r?\n/)) {
    const m = /^Populate: '(.*)' -> '(.*)' on /.exec(line);
    if (m) {
      const key = m[1].toLowerCase();
      if (!map.has(key)) map.set(key, m[2]);
    }
  }
  return map;
}

function evaluateStartup(lang: string, oracle: Oracle, delta: string): Check[] {
  const checks: Check[] = [];
  const langLine = /^Lang: ([a-z]{2}), source: (.*)$/m.exec(delta);
  check(checks, "Lang/source", langLine?.[1] === lang, langLine?.[0] ?? "нет строки Lang:");
  if (langLine) {
    const source = langLine[2].trim();
    if (lang === "en") {
      check(checks, "source (en native)", source === "(en: native, no patch)", source);
    } else {
      check(
        checks,
        `source patch_${lang}.dat`,
        source.endsWith(`patch_${lang}.dat`),
        source.endsWith(`patch_${lang}.dat`) ? source : `фолбэк/чужой dat: ${source}`,
      );
    }
  }

  check(checks, "oracle", !oracle.error, oracle.error ?? `ключей ${oracle.count}`);
  const tr = /^Translations: (\d+)$/m.exec(delta);
  check(
    checks,
    "Translations",
    tr !== null && Number(tr[1]) === oracle.count,
    tr ? `${tr[1]} (ожидалось ${oracle.count})` : "нет строки Translations:",
  );

  const replaced = [...delta.matchAll(/^Populate: replaced (\d+) texts$/gm)].map((m) =>
    Number(m[1]),
  );
  const replacedMax = replaced.length ? Math.max(...replaced) : 0;
  if (lang === "en") {
    check(
      checks,
      "Populate (en native)",
      replaced.length === 0,
      `replaced строк: ${replaced.length}`,
    );
  } else {
    check(checks, "Populate replaced >= 8", replacedMax >= 8, `replaced=${replacedMax}`);
    const map = populateMap(delta);
    for (const label of MENU_LABELS) {
      const expected = oracle.labels.get(label.toLowerCase());
      const actual = map.get(label.toLowerCase());
      check(
        checks,
        `label ${label}`,
        expected !== undefined && actual === expected,
        expected === undefined
          ? "нет ключа в оракуле"
          : actual === undefined
            ? "нет строки Populate"
            : `'${actual}' (ожидалось '${expected}')`,
      );
    }
  }

  if (lang === "en") {
    check(
      checks,
      "Font chain en",
      /^Font: preload chain en = True \(no non-ASCII characters\)$/m.test(delta),
      "ожидалась native-строка en",
    );
  } else {
    const m = new RegExp(
      `^Font: preload chain ${lang} = (True|False): needed (\\d+) .*?covered (\\d+), unrenderable (\\d+)`,
      "m",
    ).exec(delta);
    const ok = m !== null && m[1] === "True" && Number(m[3]) === Number(m[2]) && Number(m[4]) === 0;
    check(
      checks,
      "Font chain",
      ok,
      m
        ? `${m[1]}, needed=${m[2]}, covered=${m[3]}, unrenderable=${m[4]}`
        : "нет строки preload chain",
    );
  }

  const sw = /^Switcher: ready \((.*)\)$/m.exec(delta);
  const have = sw ? sw[1].split(",").map((s) => s.trim()) : [];
  const missing = ALL_PAGE_LANGS.filter((c) => !have.includes(c));
  check(
    checks,
    "Switcher 11 langs",
    sw !== null && missing.length === 0,
    missing.length ? `нет: ${missing.join(",")}` : `${have.length} языков`,
  );

  const errs = errorLines(delta);
  check(checks, "no errors", errs.length === 0, errs.length ? errs.join(" | ") : "0");
  return checks;
}

function evaluateSwitch(lang: string, oracle: Oracle, delta: string): Check[] {
  const checks: Check[] = [];
  const line = new RegExp(`^Lang switched: ${lang}, source: (.*)$`, "m").exec(delta);
  check(checks, "Lang switched", line !== null, line?.[0] ?? "нет строки Lang switched:");
  if (line && lang === "en") {
    check(
      checks,
      "source (en native)",
      line[1].trim() === "(en: native, no patch)",
      line[1].trim(),
    );
  } else if (line) {
    check(
      checks,
      `source patch_${lang}.dat`,
      line[1].trim().endsWith(`patch_${lang}.dat`),
      line[1].trim(),
    );
  }
  const tr = /^Translations: (\d+)$/m.exec(delta);
  check(
    checks,
    "Translations",
    tr !== null && Number(tr[1]) === oracle.count,
    tr ? `${tr[1]} (ожидалось ${oracle.count})` : "нет строки Translations:",
  );
  if (lang === "en") {
    check(
      checks,
      "Font chain en",
      /^Font: preload chain en = True \(no non-ASCII characters\)$/m.test(delta),
      "ожидалась native-строка en",
    );
  } else {
    const m = new RegExp(
      `^Font: preload chain ${lang} = (True|False): needed (\\d+) .*?covered (\\d+), unrenderable (\\d+)`,
      "m",
    ).exec(delta);
    const ok = m !== null && m[1] === "True" && Number(m[3]) === Number(m[2]) && Number(m[4]) === 0;
    check(
      checks,
      "Font chain",
      ok,
      m
        ? `${m[1]}, needed=${m[2]}, covered=${m[3]}, unrenderable=${m[4]}`
        : "нет строки preload chain",
    );
  }
  const errs = errorLines(delta);
  check(checks, "no errors", errs.length === 0, errs.length ? errs.join(" | ") : "0");
  return checks;
}

function summarize(checks: Check[]): string {
  const bad = checks.filter((c) => !c.ok);
  if (bad.length === 0) return checks.map((c) => c.name).join(" | ");
  return `FAIL: ${bad.map((c) => `${c.name}=${c.detail}`).join(" ; ")}`;
}

function gameRunning(script: string): boolean {
  const r = runPs(script, ["-Action", "info"]);
  return r.out.includes("CLIENT") || r.out.includes("NO_WINDOW");
}

interface Runner {
  game: string;
  modDir: string;
  log: string;
  active: string;
  winScript: string;
  shotScript: string;
}

function launch(r: Runner): number {
  const child = spawn(join(r.game, GAME_EXE), [], {
    cwd: r.game,
    detached: true,
    stdio: "ignore",
  });
  child.unref();
  return child.pid ?? 0;
}

function waitWindow(r: Runner, pid: number, timeoutMs: number): WindowInfo | null {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const info = windowInfo(r.winScript, pid);
    if (info) return info;
    if (Date.now() >= deadline) return null;
    sleep(800);
  }
}

function closeGame(r: Runner, pid: number): void {
  if (!pid) return;
  runPs(r.winScript, ["-Action", "close", "-ProcessId", String(pid), "-Timeout", "15"]);
}

function runOne(r: Runner, lang: string, shotDir: string, wantShot: boolean): LangResult {
  const started = Date.now();
  const checks: Check[] = [];
  const oracle =
    lang === "en"
      ? { count: 0, labels: new Map<string, string>() }
      : loadOracle(join(r.modDir, `patch_${lang}.dat`));
  let pid = 0;
  let screenshot: string | undefined;
  try {
    writeFileSync(r.active, lang); // ровно 2 байта, без перевода строки
    const offset = existsSync(r.log) ? statSync(r.log).size : 0;
    pid = launch(r);
    if (!pid) {
      check(checks, "launch", false, "spawn не вернул pid");
      return { lang, pass: false, checks, seconds: (Date.now() - started) / 1000 };
    }
    const win = waitWindow(r, pid, 90_000);
    check(
      checks,
      "window",
      win !== null,
      win ? `${win.width}x${win.height}` : "окно не появилось за 90 с",
    );
    // Ранний ресайз — best-effort: игра применяет своё разрешение после
    // загрузки сцены и может вернуть 1920×1440, поэтому окончательный ресайз
    // делаем ПОСЛЕ init-маркера (ниже).
    if (win) {
      runPs(r.winScript, [
        "-Action",
        "resize",
        "-ProcessId",
        String(pid),
        "-Width",
        "1300",
        "-Height",
        "780",
      ]);
    }

    const wait = waitLog(
      r.log,
      offset,
      new RegExp(`^Font: preload chain ${lang}(?: =| \\()`, "m"),
      75_000,
    );
    check(
      checks,
      "init marker",
      wait.ok,
      wait.ok ? "preload chain найден" : "нет preload chain за 75 с",
    );

    if (win) {
      const resized = runPs(r.winScript, [
        "-Action",
        "resize",
        "-ProcessId",
        String(pid),
        "-Width",
        "1300",
        "-Height",
        "780",
      ]);
      const mm = /CLIENT (\d+) (\d+)/.exec(resized.out);
      const cw = mm ? Number(mm[1]) : win.width;
      const ch = mm ? Number(mm[2]) : win.height;
      // Для рестарт-режима ресайз нужен только ради скриншота: если игра
      // полноэкранная, перевод всё равно проверяем (это не PASS-критерий).
      check(checks, "window size", true, `client ${cw}x${ch}`);
    }
    sleep(1200); // меню дорисовывается после init

    if (wantShot && win) {
      const path = join(shotDir, `lang-${lang}.png`);
      const s = shot(r.shotScript, path, pid);
      if (s) {
        screenshot = s.path;
        const ok =
          s.width > 600 && s.height > 400 && s.bytes > 50_000 && s.colors >= 8 && s.mean >= 8;
        check(
          checks,
          "screenshot",
          ok,
          `${s.width}x${s.height}, ${Math.round(s.bytes / 1024)} KiB, colors=${s.colors}, mean=${s.mean}`,
        );
      } else {
        check(checks, "screenshot", false, "shot_screen.ps1 не вернул данные");
      }
    } else if (!wantShot) {
      check(checks, "screenshot", true, "пропущен (--no-shot)");
    }

    const delta = readDelta(r.log, offset);
    checks.push(...evaluateStartup(lang, oracle, delta));
  } catch (e) {
    check(checks, "exception", false, e instanceof Error ? e.message : String(e));
  } finally {
    closeGame(r, pid);
  }
  return {
    lang,
    pass: checks.every((c) => c.ok),
    checks,
    seconds: (Date.now() - started) / 1000,
    screenshot,
  };
}

function runSwitcher(
  r: Runner,
  langs: string[],
  shotDir: string,
  wantShot: boolean,
  origin: string,
): StepResult[] {
  const checks0: Check[] = [];
  const results: StepResult[] = [];
  const offset = existsSync(r.log) ? statSync(r.log).size : 0;
  const pid = launch(r);
  if (!pid) {
    check(checks0, "launch", false, "spawn не вернул pid");
    return [{ code: "setup", pass: false, checks: checks0 }];
  }
  try {
    const win = waitWindow(r, pid, 90_000);
    check(
      checks0,
      "window",
      win !== null,
      win ? `${win.width}x${win.height}` : "окно не появилось",
    );
    if (!win) return [{ code: "-", pass: false, checks: checks0 }];
    // Ранний ресайз (до готовности страницы), окончательный — после init.
    runPs(r.winScript, [
      "-Action",
      "resize",
      "-ProcessId",
      String(pid),
      "-Width",
      "1300",
      "-Height",
      "780",
    ]);
    const init = waitLog(r.log, offset, /^Switcher: ready \(.*\)$/m, 75_000);
    check(checks0, "init marker", init.ok, init.ok ? "Switcher ready" : "нет Switcher: ready");
    if (!init.ok) return [{ code: "-", pass: false, checks: checks0 }];
    const resized = runPs(r.winScript, [
      "-Action",
      "resize",
      "-ProcessId",
      String(pid),
      "-Width",
      "1300",
      "-Height",
      "780",
    ]);
    const mm = /CLIENT (\d+) (\d+)/.exec(resized.out);
    const cw = mm ? Number(mm[1]) : win.width;
    const ch = mm ? Number(mm[2]) : win.height;
    check(checks0, "resize", cw > 200 && cw < 1500 && ch > 200 && ch < 1000, `client ${cw}x${ch}`);
    sleep(800);

    const chip = chipCenter(cw, ch);
    // Чип языка появляется в Update() только когда найден канвас главного
    // меню, поэтому «клик сразу после Switcher: ready» может уйти в пустоту.
    // Двигаем курсор: hover в логе доказывает, что чип уже видим и под курсором.
    const moveTo = (x: number, y: number) =>
      runPs(r.winScript, [
        "-Action",
        "move",
        "-ProcessId",
        String(pid),
        "-X",
        String(Math.round(x)),
        "-Y",
        String(Math.round(y)),
      ]);
    moveTo(10, 10);
    sleep(300);
    let hoverOffset = existsSync(r.log) ? statSync(r.log).size : 0;
    let moveOut = moveTo(chip.x, chip.y);
    let hovered = waitLog(r.log, hoverOffset, /^Chip: hover$/m, 12_000);
    if (!hovered.ok) {
      moveTo(10, 10);
      sleep(400);
      hoverOffset = existsSync(r.log) ? statSync(r.log).size : 0;
      moveOut = moveTo(chip.x, chip.y);
      hovered = waitLog(r.log, hoverOffset, /^Chip: hover$/m, 8_000);
    }
    check(checks0, "focus", moveOut.out.includes("FOCUS ok"), moveOut.out.replace(/\n/g, " "));
    check(checks0, "chip visible", hovered.ok, hovered.ok ? "hover получен" : "нет Chip: hover");

    let opened = { ok: false } as { ok: boolean };
    let clickOut = "";
    if (hovered.ok) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const chipOffset = existsSync(r.log) ? statSync(r.log).size : 0;
        clickOut = runPs(r.winScript, [
          "-Action",
          "click",
          "-ProcessId",
          String(pid),
          "-X",
          String(Math.round(chip.x)),
          "-Y",
          String(Math.round(chip.y)),
        ]).out;
        opened = waitLog(r.log, chipOffset, /^Chip: click$/m, 5_000);
        if (opened.ok) break;
        sleep(600);
      }
    }
    check(
      checks0,
      "chip click",
      clickOut.includes("CLICK ") && opened.ok,
      `${clickOut.replace(/\n/g, " ")}${opened.ok ? "" : " (нет Chip: click)"}`,
    );
    if (wantShot) {
      const panel = shot(r.shotScript, join(shotDir, "lang-switcher-panel.png"), pid);
      check(
        checks0,
        "panel shot",
        panel !== null && panel.width > 600 && panel.height > 400 && panel.colors >= 8,
        panel
          ? `${panel.width}x${panel.height}, ${Math.round(panel.bytes / 1024)} KiB`
          : "нет снимка",
      );
    }
    if (!opened.ok) return [{ code: "-", pass: false, checks: checks0 }];

    // Порядок: сначала все, кроме текущего, текущий — последним (реальный switch).
    const order = [...langs.filter((c) => c !== origin), ...langs.filter((c) => c === origin)];
    for (const code of order) {
      const oracle =
        code === "en"
          ? { count: 0, labels: new Map<string, string>() }
          : loadOracle(join(r.modDir, `patch_${code}.dat`));
      const idx = UI_LANGUAGE_PAGE.languages.findIndex((l) => l.code === code);
      if (idx < 0) {
        results.push({
          code,
          pass: false,
          checks: [{ name: "tile", ok: false, detail: "нет плитки" }],
        });
        continue;
      }
      const c = tileCenter(cw, ch, idx);
      const stepOffset = existsSync(r.log) ? statSync(r.log).size : 0;
      const click = runPs(r.winScript, [
        "-Action",
        "click",
        "-ProcessId",
        String(pid),
        "-X",
        String(Math.round(c.x)),
        "-Y",
        String(Math.round(c.y)),
      ]);
      const switched = waitLog(
        r.log,
        stepOffset,
        new RegExp(`^Lang switched: ${code},`, "m"),
        10_000,
      );
      if (!switched.ok) {
        results.push({
          code,
          pass: false,
          checks: [
            {
              name: "click",
              ok: click.out.includes("CLICK "),
              detail: click.out.replace(/\n/g, " "),
            },
            { name: "Lang switched", ok: false, detail: "нет строки за 10 с" },
          ],
        });
        continue;
      }
      waitLog(
        r.log,
        stepOffset,
        new RegExp(`^Font: preload chain ${code}(?: =| \\()`, "m"),
        10_000,
      );
      const delta = readDelta(r.log, stepOffset);
      const stepChecks = evaluateSwitch(code, oracle, delta);
      results.push({ code, pass: stepChecks.every((x) => x.ok), checks: stepChecks });
    }
  } finally {
    closeGame(r, pid);
  }
  if (checks0.some((c) => !c.ok)) {
    results.unshift({ code: "setup", pass: false, checks: checks0 });
  }
  return results;
}

function printLangResults(results: LangResult[]): void {
  console.log("\n=== ЯЗЫКИ (рестарт на каждый) ===");
  for (const r of results) {
    console.log(
      `[${r.pass ? "PASS" : "FAIL"}] ${r.lang.padEnd(3)} ${r.seconds.toFixed(1)} с  ${summarize(r.checks)}`,
    );
    if (!r.pass) {
      for (const c of r.checks.filter((x) => !x.ok))
        console.log(`        - ${c.name}: ${c.detail}`);
    }
  }
}

function printSwitchResults(results: StepResult[]): void {
  console.log("\n=== ПЕРЕКЛЮЧАТЕЛЬ (один запуск, клики) ===");
  for (const r of results) {
    console.log(`[${r.pass ? "PASS" : "FAIL"}] ${r.code.padEnd(6)} ${summarize(r.checks)}`);
    if (!r.pass) {
      for (const c of r.checks.filter((x) => !x.ok))
        console.log(`        - ${c.name}: ${c.detail}`);
    }
  }
}

function writeReport(dir: string, payload: unknown): void {
  mkdirSync(dir, { recursive: true });
  const mode = (payload as { mode?: string }).mode ?? "run";
  writeFileSync(join(dir, `lang-e2e-${mode}-report.json`), `${JSON.stringify(payload, null, 2)}\n`);
}

function main(argv: string[]): number {
  const cli = parseArgs(argv);
  if (cli.help) {
    console.log(
      [
        "lang_e2e.mts — живой e2e языков TCNN",
        "",
        "node .opencode/skills/deploy-translator/scripts/lang_e2e.mts",
        "  --langs ru,de     только эти языки",
        "  --no-shot         без скриншотов",
        "  --switcher        один запуск, клики по плиткам страницы языка",
        "",
        "Игра должна быть закрыта. active_lang.txt восстанавливается в finally.",
      ].join("\n"),
    );
    return 0;
  }

  const game = findGameDir();
  if (!game) {
    console.error("Игра не найдена. Задайте TCNN_GAME_DIR=<путь к папке игры>.");
    return 1;
  }
  const modDir = join(game, MODS_FOLDER, MOD_FOLDER);
  if (!existsSync(join(modDir, "NeonTranslatorDX.dll"))) {
    console.error(`Мод не установлен: ${modDir}`);
    return 1;
  }
  const scriptsDir = join(REPO_ROOT, ".opencode", "skills", "deploy-translator", "scripts");
  const runner: Runner = {
    game,
    modDir,
    log: join(modDir, LOG_NAME),
    active: join(modDir, ACTIVE_LANG),
    winScript: join(scriptsDir, "e2e_window.ps1"),
    shotScript: join(scriptsDir, "shot_screen.ps1"),
  };
  if (!existsSync(runner.winScript) || !existsSync(runner.shotScript)) {
    console.error(
      "нет вспомогательных PowerShell-скриптов рядом (e2e_window.ps1 / shot_screen.ps1)",
    );
    return 1;
  }
  if (gameRunning(runner.winScript)) {
    console.error("Игра уже запущена — закройте её перед e2e (скрипт не убивает чужую сессию).");
    return 1;
  }

  const originalActive = existsSync(runner.active)
    ? readFileSync(runner.active)
    : Buffer.from("en");
  const originalLang = originalActive.toString("utf8").trim() || "en";
  const shotDir = join(REPO_ROOT, "tmp", "e2e");
  mkdirSync(shotDir, { recursive: true });
  const started = Date.now();
  let exit = 0;

  console.log(`Игра: ${game}`);
  console.log(
    `Режим: ${cli.switcher ? "switcher" : "restart"}; языки: ${cli.langs.join(",")}; shot=${cli.shot}`,
  );

  try {
    if (cli.switcher) {
      const results = runSwitcher(runner, cli.langs, shotDir, cli.shot, originalLang);
      printSwitchResults(results);
      const pass = results.every((r) => r.pass);
      exit = pass ? 0 : 1;
      writeReport(shotDir, {
        generatedAt: new Date().toISOString(),
        mode: "switcher",
        game,
        originalLang,
        seconds: (Date.now() - started) / 1000,
        pass,
        results,
      });
    } else {
      const results: LangResult[] = [];
      for (const lang of cli.langs) {
        process.stdout.write(`… ${lang} `);
        const r = runOne(runner, lang, shotDir, cli.shot);
        process.stdout.write(`-> ${r.pass ? "PASS" : "FAIL"} (${r.seconds.toFixed(1)} с)\n`);
        results.push(r);
      }
      printLangResults(results);
      const pass = results.every((r) => r.pass);
      exit = pass ? 0 : 1;
      console.log(
        `\nИтого: ${results.filter((r) => r.pass).length}/${results.length} PASS, ${((Date.now() - started) / 1000).toFixed(1)} с`,
      );
      writeReport(shotDir, {
        generatedAt: new Date().toISOString(),
        mode: "restart",
        game,
        originalLang,
        seconds: (Date.now() - started) / 1000,
        pass,
        results,
      });
    }
  } finally {
    // Янтарная линия: язык и запущенная игра не должны пережить прогон.
    try {
      writeFileSync(runner.active, originalActive);
      console.log(`active_lang.txt восстановлен: ${originalLang}`);
    } catch (e) {
      console.error(
        `не удалось восстановить active_lang.txt: ${e instanceof Error ? e.message : e}`,
      );
    }
    if (gameRunning(runner.winScript)) {
      console.log("закрываю оставшуюся игру…");
      runPs(runner.winScript, ["-Action", "close", "-Timeout", "10"]);
    }
  }
  return exit;
}

if (import.meta.filename === process.argv[1]) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  }
}
