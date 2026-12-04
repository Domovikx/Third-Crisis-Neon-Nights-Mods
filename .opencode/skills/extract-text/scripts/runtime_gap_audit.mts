/**
 * runtime_gap_audit.mts — НЕБЛОКИРУЮЩИЙ аудит «собираемых» строк.
 *
 * Класс дефекта: игра собирает текст в рантайме из литерала + числа/имени,
 * поэтому в POT попадает только литерал (или ничего), и перевод не срабатывает.
 * Свежий пример — BUG-0047: `1 / 4 Key pieces found` (PlayMaker
 * ConvertIntToString ×2 → BuildString → PMA_ShowNotificationVariable).
 * Похожие прошлые: BUG-0032 (pinup popup), BUG-0038 (kitty popup),
 * BUG-0041 (party notices), BUG-0037 (task counters).
 *
 * Два источника кандидатов:
 *   a) дамп Unity/PlayMaker `tmp/dump/*.jsonl` — записи, где рядом с
 *      BuildString / ConvertIntToString / PMA_ShowNotification* / SetText
 *      лежат литеральные куски текста;
 *   b) Managed-сборки игры (`Assembly-CSharp.dll` и др.) — строки `#US` с
 *      `{0}`/`{1}`. Наш экстрактор СОЗНАТЕЛЬНО выбрасывает строки с
 *      `{}[]<>();=`, поэтому такие литералы никогда не попадают в POT.
 *
 * Каждый кандидат проверяется на покрытие: есть ли он (или его литеральная
 * часть) в `po/template.pot`, `config/ui-language-page.mts` →
 * `runtimeTemplates` / `runtimeStrings`. Итог: covered / gap / noise.
 *
 * Скрипт НЕ правит данные, всегда завершается кодом 0 — это отчёт для
 * человека, а не гейт.
 *
 *   node .opencode/skills/extract-text/scripts/runtime_gap_audit.mts
 *   node .opencode/skills/extract-text/scripts/runtime_gap_audit.mts --json
 *   node .opencode/skills/extract-text/scripts/runtime_gap_audit.mts --out bugs/attachments/runtime-gaps.md
 *   node .opencode/skills/extract-text/scripts/runtime_gap_audit.mts --dump tmp/dump --managed "<игра>/_Data/Managed"
 *   node .opencode/skills/extract-text/scripts/runtime_gap_audit.mts --all-dlls
 *
 * Повод: BUG-0047 (`bugs/BUG-0047-key-pieces-counter.md`).
 */
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import process from "node:process";

import { UI_LANGUAGE_PAGE } from "../../../../config/ui-language-page.mts";
import { GAME_DATA_FOLDER, findGameDir } from "../../../../scripts/game_dir.mts";
import { parsePo } from "./po_file.mts";

const ROOT = resolve(import.meta.dirname, "../../../..");

/** Языки/шаблоны спека: берём английские ключи (источник правды). */
const TEMPLATES = (UI_LANGUAGE_PAGE.runtimeTemplates ?? []) as readonly Record<string, string>[];
const RUNTIME_STRINGS = (UI_LANGUAGE_PAGE.runtimeStrings ?? []) as readonly Record<
  string,
  string
>[];

export const USAGE = `runtime_gap_audit — аудит строк, собираемых в рантайме

  --dump <dir>      дамп JSONL (по умолчанию tmp/dump)
  --managed <dir>   папка Managed игры (по умолчанию из установки Steam)
  --game <dir>      корень игры (иначе автопоиск игры)
  --pot <path>      шаблон POT (по умолчанию po/template.pot)
  --all-dlls        сканировать все сборки Managed, а не только игровые
  --json            отчёт в JSON
  --out <path>      записать человекочитаемый отчёт в файл
  --include-noise   показать каждую noise-строку, а не только счётчики
  --max <n>         предел кандидатов на источник (0 — без предела)`;

export type CandidateSource = "dump" | "dll";
export type VerdictStatus = "covered" | "gap" | "noise";
export type Priority = "P0" | "P1" | "P2";

export interface Placeholder {
  /** Индекс в шаблоне (`{0}`, `{1}`). */
  index: number;
  /** Откуда берётся динамическая часть. */
  source: string;
}

export interface RuntimeCandidate {
  source: CandidateSource;
  /** Предлагаемая английская строка рантайм-шаблона (`{n}` — динамика). */
  template: string;
  /** Исходный литеральный кусок (как в дампе/сборке). */
  literal: string;
  /** Литерал без rich-тегов и служебной обвязки. */
  clean: string;
  /** Механизм сборки: PlayMaker BuildString, DLL string.Format и т.п. */
  mechanism: string;
  /** Где найдено: файл/pid/ассет либо сборка. */
  evidence: Record<string, string | number>;
  placeholders: Placeholder[];
}

export interface Verdict {
  candidate: RuntimeCandidate;
  status: VerdictStatus;
  /** Машинная причина: template-exact, template-literal, pot-static, … */
  reason: string;
  /** Человеческое пояснение (для gap — что делать). */
  note?: string;
  priority?: Priority;
}

export interface CoverageIndex {
  /** Живые (без `#, skip`) msgid, нормализованные. */
  potActive: Set<string>;
  /** Все msgid POT, включая skip. */
  potAll: Set<string>;
  templates: {
    en: string;
    norm: string;
    words: string[];
    placeholders: number;
  }[];
  strings: { en: string; norm: string }[];
}

export interface RuntimeGapReport {
  generated: string;
  sources: {
    dump: {
      dir: string;
      files: number;
      records: number;
      candidates: number;
      noise: number;
      skipped: number;
    };
    dll: {
      dir: string;
      assemblies: number;
      scanned: string[];
      candidates: number;
      noise: number;
      skipped: number;
    };
  };
  coverage: { potEntries: number; templates: number; strings: number };
  counts: { candidates: number; covered: number; gap: number; noise: number };
  verdicts: Verdict[];
  /** Отброшенные строки по причинам (с примерами). */
  noise: NoiseStat[];
}

export interface NoiseStat {
  reason: string;
  count: number;
  examples: string[];
}

/** Накопитель отброшенных строк по причине (примеры — до 3 на причину). */
export interface NoiseTally {
  reason: string;
  count: number;
  examples: string[];
}

function addNoise(map: Map<string, NoiseTally>, reason: string, example: string): void {
  const item = map.get(reason) ?? { reason, count: 0, examples: [] };
  item.count += 1;
  if (item.examples.length < 3) item.examples.push(example.slice(0, 120));
  map.set(reason, item);
}

function noiseList(map: Map<string, NoiseTally>): NoiseStat[] {
  return [...map.values()].sort((a, b) => b.count - a.count);
}

// ---------------------------------------------------------------- normalize

/** TMP/Unity rich-теги, которые игра ставит вокруг текста. */
const TMP_TAG_RX =
  /<\/?(?:b|i|u|s|color|size|material|font|br|mark|alpha|indent|line-height|link|lowercase|uppercase|smallcaps|sprite|style|nobr|page|space|pos|voffset|cspace|mspace|width|align|gradient|rotate|ph)(?:=[^>]*)?>/gi;

/** Снять rich-теги, оставив текст между ними. */
export function stripTags(text: string): string {
  return text.replace(TMP_TAG_RX, " ");
}

/** Нормализация для сравнения: без тегов/плейсхолдеров/пунктуации, lower-case. */
export function normalizeText(text: string): string {
  return stripTags(text)
    .replace(/\{\d+(?::[^}]*)?\}/g, " ")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** Слова шаблона без динамических частей. */
export function templateWords(text: string): string[] {
  const norm = normalizeText(text);
  return norm ? norm.split(" ") : [];
}

/** Число плейсхолдеров `{n}` в строке. */
export function placeholderCount(text: string): number {
  return [...text.matchAll(/\{\d+\}/g)].length;
}

/** literal-слова входят в шаблон подряд (одно слово — только длинное ≥ 6 букв). */
export function wordsContained(needle: string[], haystack: string[]): boolean {
  if (!needle.length || needle.length > haystack.length) return false;
  if (needle.length === 1 && needle[0].length < 6) return false;
  for (let i = 0; i + needle.length <= haystack.length; i += 1) {
    if (needle.every((word, k) => haystack[i + k] === word)) return true;
  }
  return false;
}

// ---------------------------------------------------------------- coverage

/** Собрать индекс покрытия из POT и спека страницы языка. */
export function collectCoverage(potPath: string): CoverageIndex {
  const entries = existsSync(potPath) ? parsePo(readFileSync(potPath, "utf8")) : [];
  const potActive = new Set<string>();
  const potAll = new Set<string>();
  for (const entry of entries) {
    if (!entry.msgid) continue;
    const norm = normalizeText(entry.msgid);
    if (!norm) continue;
    potAll.add(norm);
    // `#, skip` не попадает в `.dat`: для игрока такой строки в словаре нет.
    if (!entry.flags.includes("skip")) potActive.add(norm);
  }
  return {
    potActive,
    potAll,
    templates: TEMPLATES.map((row) => ({
      en: row.en,
      norm: normalizeText(row.en),
      words: templateWords(row.en),
      placeholders: placeholderCount(row.en),
    })),
    strings: RUNTIME_STRINGS.map((row) => ({ en: row.en, norm: normalizeText(row.en) })),
  };
}

/**
 * Проверка покрытия. Порядок важен:
 *   1) точный шаблон (с тем же числом `{n}`);
 *   2) рантайм-строка;
 *   3) литерал кандидата целиком входит в литерал шаблона (BUG-0047);
 *   4) статическая строка (без плейсхолдеров) уже живёт в POT;
 *   5) иначе gap, с пометкой, если литерал в POT есть, а шаблона нет.
 */
export function classifyCandidate(candidate: RuntimeCandidate, cov: CoverageIndex): Verdict {
  const norm = normalizeText(candidate.template);
  const words = templateWords(candidate.template);
  const placeholders = placeholderCount(candidate.template);

  const exact = cov.templates.find((t) => t.norm === norm && t.placeholders === placeholders);
  if (exact) {
    return { candidate, status: "covered", reason: "template-exact", note: `шаблон: ${exact.en}` };
  }

  const runtimeString = cov.strings.find(
    (s) => s.norm === normalizeText(candidate.clean) && placeholderCount(s.en) === placeholders,
  );
  if (runtimeString) {
    return {
      candidate,
      status: "covered",
      reason: "runtime-string",
      note: `runtimeStrings: ${runtimeString.en}`,
    };
  }

  if (
    placeholders > 0 &&
    words.length > 0 &&
    // Одно слово — только длинное: иначе `found` цепляется к любому шаблону.
    (words.length > 1 || words[0].length >= 6) &&
    cov.templates.some((t) => wordsContained(words, t.words))
  ) {
    const tpl = cov.templates.find((t) => wordsContained(words, t.words));
    return {
      candidate,
      status: "covered",
      reason: "template-literal",
      note: `литерал покрыт шаблоном: ${tpl?.en ?? ""}`,
    };
  }

  if (placeholders === 0 && cov.potActive.has(norm)) {
    return {
      candidate,
      status: "covered",
      reason: "pot-static",
      note: "статическая строка переводится словарём",
    };
  }

  const literalInPot = cov.potAll.has(norm);
  return {
    candidate,
    status: "gap",
    reason: literalInPot ? "pot-literal-only" : "missing",
    note: literalInPot
      ? "литерал есть в POT, но собранная строка — нет; нужен runtimeTemplate"
      : "ни в POT, ни в рантайм-шаблонах",
  };
}

// ---------------------------------------------------------------- dump side

/** Маркеры PlayMaker/Unity, рядом с которыми ищем литералы. */
const ACTION_MARKER_RX =
  /(?:^|\.)(BuildString|ConvertIntToString|ConvertFloatToString|FormatString|StringFormat|SetStringValue|SetText|PMA_ShowNotification|PMA_ShowNotificationVariable|PMA_TextMeshProSetText)$/;
const BUILD_RX = /(?:^|\.)BuildString$/;
const NOTIFY_RX = /(?:PMA_ShowNotification|PMA_TextMeshProSetText)$/;

/** Поля PlayMaker-экшенов: на них обрываем окно поиска значений. */
const STOP_FIELDS = new Set([
  "stringParts",
  "separator",
  "addToEnd",
  "storeResult",
  "storeValue",
  "storeString",
  "everyFrame",
  "gameObject",
  "activate",
  "recursive",
  "resetOnExit",
  "Message",
  "TextColor",
  "Duration",
  "Text",
  "Format",
  "array",
  "length",
  "intVariable",
  "stringVariable",
  "intValue",
  "boolVariable",
  "boolValue",
  "floatVariable",
  "floatValue",
  "format",
  "component",
  "behaviour",
  "componentType",
  "variableName",
  "fsmName",
  "Target",
  "Owner",
  "Style",
]);

/** Значения-идентификаторы: не текст для игрока. */
const IDENTIFIER_RX =
  /^(?:HutongGames|Asuna|ANToolkit|UnityEngine|System|NeonNights|Coffee|LeTai|TMPro)\b/;

/** Одиночные служебные значения FSM. */
const FSM_VALUES = new Set([
  "FINISHED",
  "Yes",
  "No",
  "True",
  "False",
  "Done",
  "None",
  "Do Nothing",
  "Null",
]);

/** Убрать теги и служебную обвязку из литерала дампа. */
export function cleanDumpFragment(raw: string): string {
  let text = stripTags(raw).replace(/\s+/g, " ").trim();
  // Литерал часто склеен с разметкой: `>Charges:<b></color>` → `Charges:`.
  text = text.replace(/^[>|•·\-–—\s]+/, "").trim();
  return text;
}

/**
 * Причина, почему литерал из дампа — не текст для игрока (`null` — текст).
 * Правила узкие: отсекаем имена переменных/ассетов/FSM-значения, а не
 * «всё, что не похоже на фразу», чтобы не потерять реальные уведомления.
 */
export function dumpNoiseReason(clean: string): string | null {
  if (!clean) return "markup-only";
  if (clean.length < 3) return "short";
  if (clean.length > 160) return "too-long";
  if (!/[A-Za-z]/.test(clean)) return "no-letters";
  if (/[\\/]/.test(clean)) return "path";
  if (/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/i.test(clean)) return "guid";
  if (clean.includes("_")) return "identifier";
  if (/(?:^|\s)[a-z]+[A-Z][A-Za-z]*/.test(clean)) return "camelcase";
  if (IDENTIFIER_RX.test(clean)) return "type-name";
  if (FSM_VALUES.has(clean)) return "fsm-value";
  if (STOP_FIELDS.has(clean)) return "fsm-field";
  if (/ (?:String|Count|Variable|Value|Name|Event|Key|Index|Bool|Int|Float|Object)$/.test(clean)) {
    return "fsm-variable";
  }

  const words = clean.split(/\s+/).filter(Boolean);
  const label = /^[A-Z][a-z]+:$/.test(clean);
  if (words.length === 1 && !label) return "single-token";
  if (words.length === 1 && label) return null;

  const lowerWords = words.filter((word) => /^[a-z]{2,}/.test(word));
  if (!lowerWords.length) return "no-lowercase";
  return null;
}

/** Сколько в записи действий ConvertIntToString/ConvertFloatToString. */
export function countNumberConversions(raws: readonly string[]): number {
  let n = 0;
  for (const raw of raws) {
    if (/(?:ConvertIntToString|ConvertFloatToString)$/.test(raw)) n += 1;
  }
  return n;
}

/**
 * Реконструкция шаблона из литерала. Разделитель счётчика (`/`) — отдельный
 * FsmString и в `raw_strings` не попадает (BUG-0047), поэтому для пары
 * преобразований используется игровая конвенция `{0} / {1} …`.
 */
export function reconstructTemplate(clean: string, conversions: number): string {
  if (clean.endsWith("{")) return clean;
  if (/^[A-Z][a-z]+:$/.test(clean)) return `${clean} {0}`;
  if (conversions >= 2) return `{0} / {1} ${clean}`;
  if (conversions === 1) return `{0} ${clean}`;
  return clean;
}

function placeholdersFor(clean: string, conversions: number): Placeholder[] {
  if (/^[A-Z][a-z]+:$/.test(clean)) {
    return [{ index: 0, source: "значение FsmString/число рядом с BuildString" }];
  }
  if (conversions >= 2) {
    return [
      { index: 0, source: "ConvertIntToString #1 (текущее число)" },
      { index: 1, source: "ConvertIntToString #2 (всего)" },
    ];
  }
  if (conversions === 1) {
    return [{ index: 0, source: "ConvertIntToString (число)" }];
  }
  return [];
}

/** Кандидаты из одной записи дампа (чистая функция для тестов). */
export function extractDumpCandidatesFromRecord(
  record: {
    asset?: string;
    path_id?: number;
    raw_strings?: unknown[];
  },
  noise?: Map<string, NoiseTally>,
): RuntimeCandidate[] {
  const raws = (record.raw_strings ?? []).filter((s): s is string => typeof s === "string");
  if (raws.length <= 4) return []; // заглушки prefab-ссылок: только имя типа
  const conversions = countNumberConversions(raws);
  const out: RuntimeCandidate[] = [];
  const seen = new Set<string>();

  for (const [index, marker] of raws.entries()) {
    if (!ACTION_MARKER_RX.test(marker)) continue;
    const isBuild = BUILD_RX.test(marker);
    const isNotify = NOTIFY_RX.test(marker);
    if (!isBuild && !isNotify) continue;

    const window: string[] = [];
    for (let j = index + 1; j < Math.min(raws.length, index + 30); j += 1) {
      const value = raws[j];
      if (STOP_FIELDS.has(value)) break;
      if (IDENTIFIER_RX.test(value)) continue;
      window.push(value);
    }

    for (const raw of window) {
      const clean = cleanDumpFragment(raw);
      const reason = dumpNoiseReason(clean);
      if (reason) {
        if (noise) addNoise(noise, reason, raw);
        continue;
      }
      const template = reconstructTemplate(clean, isBuild ? conversions : 0);
      const key = `${template}\u0000${raw}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        source: "dump",
        template,
        literal: raw,
        clean,
        mechanism: isBuild
          ? `PlayMaker BuildString${conversions ? ` + ${conversions}×ConvertIntToString` : ""}`
          : `PlayMaker ${marker.split(".").pop() ?? "notification"}`,
        evidence: {
          file: "",
          pathId: record.path_id ?? 0,
          asset: record.asset ?? "",
          recordIndex: index,
        },
        placeholders: placeholdersFor(clean, isBuild ? conversions : 0),
      });
    }
  }
  return out;
}

export interface DumpScan {
  candidates: RuntimeCandidate[];
  files: number;
  records: number;
  skipped: number;
  noise: NoiseStat[];
}

/** Пройти весь дамп `*.jsonl` потоково (по файлу), не держа 134 МБ в памяти. */
export function scanDump(dir: string): DumpScan {
  const noise = new Map<string, NoiseTally>();
  const result: DumpScan = { candidates: [], files: 0, records: 0, skipped: 0, noise: [] };
  if (!existsSync(dir)) return result;
  const seen = new Set<string>();
  for (const file of readdirSync(dir).sort()) {
    if (!file.toLowerCase().endsWith(".jsonl")) continue;
    result.files += 1;
    const text = readFileSync(join(dir, file), "utf8");
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      let record: { asset?: string; path_id?: number; raw_strings?: unknown[] };
      try {
        record = JSON.parse(line) as typeof record;
      } catch {
        result.skipped += 1;
        continue;
      }
      result.records += 1;
      for (const candidate of extractDumpCandidatesFromRecord(record, noise)) {
        const evidence = { ...candidate.evidence, file };
        const key = candidate.template;
        if (seen.has(key)) continue;
        seen.add(key);
        result.candidates.push({ ...candidate, evidence });
      }
    }
  }
  result.noise = noiseList(noise);
  return result;
}

// ---------------------------------------------------------------- DLL side

/** Игровые сборки: в них живут строки геймплея, а не фреймворка. */
export function isGameAssembly(name: string): boolean {
  return /^(?:Assembly-CSharp(?:-firstpass)?|ANToolkit(?:\.Utility)?|PlayMaker|Asuna|NeonNights)[^/\\]*\.dll$/i.test(
    name,
  );
}

/** Причина, почему DLL-строка — не текст для игрока (`null` — кандидат). */
export function dllNoiseReason(text: string): string | null {
  if (!text) return "empty";
  if (text.length < 4) return "short";
  if (text.length > 300) return "too-long";
  if (!/[A-Za-z]{2,}/.test(text)) return "no-letters";
  if (/^\s*\[/.test(text)) return "debug-log";
  // Консольные команды разработчика (CLASS-1, проверено 2026-12-04): строки
  // лежат в куче #US вплотную к `Added all items.`, `noclipping is now …`,
  // `TimeScale is now …`, `Pose`, `expressions/` — игроку не показываются.
  if (/^\{0\}'s \{1\} (?:value|max) is now \{2\}!$/.test(text)) return "console-command";
  if (/^Task: '\{0\}' has progressed to \{1\} progress!$/.test(text)) return "console-command";
  if (/^Stat '\{0\}' has been set to \{1\}!$/.test(text)) return "console-command";
  if (/\{\d+:[^}]+\}/.test(text)) return "format-spec";
  if (/^\s*(?:The count is|Test|Debug)\b/i.test(text)) return "debug-log";

  const debugRx =
    /\b(?:Exception|Error|Warning|Debug|Assert|Failed|Could not|Couldn't|Missing|Invalid|not found|No\s+[^.]{0,30}\s+found|must be|should be|out of range|does not|is not supported|not supported|not allowed|unable to|Trying to|Please |expected |only supported|only allowed|is null|was null|is negative|exceeds |mismatch|initialized[: ]|prefab found|ScrollRect found)\b/i;
  if (debugRx.test(text)) return "debug-log";

  if (
    /=>|!=|\bnull\b|\.\w+\(|\b(?:System|UnityEngine|HutongGames|ANToolkit|Asuna|Newtonsoft|Microsoft|Mono)\.[A-Za-z]/.test(
      text,
    )
  ) {
    return "code";
  }
  if (/(?:^|[\s;|])\w+\s*=\s*\{/.test(text)) return "debug-log";
  if (
    /\b(?:IsFadingIn|IsFadingOut|FadeRoutine|FadeRenderer|Fade Routine|Play position|StayLoaded|LoadingComplete|SlotIndex|verts|tris|culled|initialized|beam pos|follower|skeleton)\b/.test(
      text,
    )
  ) {
    return "debug-log";
  }
  if (
    /\b(?:Skipping|dry run|already has|only has|maximum amount|in category|ANResourceSprite|SteamManager|Lovense|Toys found|count is)\b/i.test(
      text,
    )
  ) {
    return "debug-log";
  }
  if (/^(?:Loop|Name|CanSave|in category)\b/.test(text)) return "debug-log";
  if (/[A-Za-z0-9]\/[A-Za-z]/.test(text) || /[\\]/.test(text)) return "asset-path";
  if (/<ph\{|<\/ph\{|\\u\{|\\U\{/.test(text)) return "markup-fragment";
  // Обрывок форматной строки: закрывающий тег без открывающего (куча #US
  // разбита служебными записями, и скан видит только хвост).
  for (const tag of ["color", "b", "i", "size"]) {
    const open = (text.match(new RegExp(`<${tag}\\b`, "gi")) ?? []).length;
    const close = (text.match(new RegExp(`</${tag}>`, "gi")) ?? []).length;
    if (close > open) return "markup-fragment";
  }

  // Мусор из UTF-16-скана: строка обязана быть почти целиком ASCII.
  const ascii = (text.match(/[\u0020-\u007E]/g) ?? []).length;
  if (ascii / text.length < 0.8) return "binary-garbage";

  const words = (normalizeText(text).match(/[a-z]{2,}/g) ?? []).filter((word) => word.length >= 2);
  if (!words.length) return "no-text";
  if (words.length === 1 && words[0].length < 3) return "no-text";
  if (!/\s/.test(text) && !/[<>:]/.test(text)) return "single-token";
  return null;
}

/** Все строки-candidates из буфера сборки (UTF-16LE, сдвиги 0 и 1). */
export function extractDllStrings(buffer: Buffer): string[] {
  const out = new Set<string>();
  for (const shift of [0, 1]) {
    const text = buffer.subarray(shift).toString("utf16le");
    const rx = /[\u0020-\u007E\u00A0-\u04FF\u2018-\u203A\u0370-\u03FF]{4,400}/g;
    let match: RegExpExecArray | null;
    while ((match = rx.exec(text))) {
      const value = match[0];
      if (!/\{\d+\}/.test(value)) continue;
      out.add(value.trim());
    }
  }
  return [...out];
}

export interface DllScan {
  candidates: RuntimeCandidate[];
  assemblies: number;
  scanned: string[];
  skipped: number;
  noise: NoiseStat[];
}

/**
 * Привести индексы `{n}` к 0-based подряд (требование `runtimeTemplates`).
 * Возвращает и карту переименования для отчёта.
 */
export function renumberPlaceholders(text: string): {
  text: string;
  mapping: { from: number; to: number }[];
} {
  const mapping: { from: number; to: number }[] = [];
  const seen = new Map<number, number>();
  const out = text.replace(/\{(\d+)\}/g, (_, raw: string) => {
    const from = Number(raw);
    let to = seen.get(from);
    if (to === undefined) {
      to = seen.size;
      seen.set(from, to);
      mapping.push({ from, to });
    }
    return `{${to}}`;
  });
  return { text: out, mapping };
}

/** Скан Managed-сборок. `all` — все DLL, иначе только игровые. */
export function scanManaged(dir: string, all = false): DllScan {
  const noise = new Map<string, NoiseTally>();
  const result: DllScan = {
    candidates: [],
    assemblies: 0,
    scanned: [],
    skipped: 0,
    noise: [],
  };
  if (!existsSync(dir)) return result;
  const seen = new Set<string>();
  for (const file of readdirSync(dir).sort()) {
    if (!file.toLowerCase().endsWith(".dll")) continue;
    if (!all && !isGameAssembly(file)) continue;
    result.assemblies += 1;
    result.scanned.push(file);
    let buffer: Buffer;
    try {
      buffer = readFileSync(join(dir, file));
    } catch {
      result.skipped += 1;
      continue;
    }
    for (const raw of extractDllStrings(buffer)) {
      const clean = raw.replace(/\s+/g, " ").trim();
      const reason = dllNoiseReason(clean);
      if (reason) {
        addNoise(noise, reason, clean);
        continue;
      }
      if (seen.has(clean)) continue;
      seen.add(clean);
      const renamed = renumberPlaceholders(clean);
      const evidence: Record<string, string> = { assembly: file };
      if (renamed.mapping.some((m) => m.from !== m.to)) {
        evidence.originalPlaceholders = renamed.mapping
          .map((m) => `{${m.from}}→{${m.to}}`)
          .join(", ");
      }
      result.candidates.push({
        source: "dll",
        template: renamed.text,
        literal: raw,
        clean: renamed.text
          .replace(/\{\d+\}/g, " ")
          .replace(/\s+/g, " ")
          .trim(),
        mechanism: "DLL format string (#US)",
        evidence,
        placeholders: [...renamed.text.matchAll(/\{(\d+)\}/g)].map((m) => ({
          index: Number(m[1]),
          source: "аргумент string.Format/интерполяции в C#",
        })),
      });
    }
  }
  result.noise = noiseList(noise);
  return result;
}

// ---------------------------------------------------------------- report

/** Порция: P0 — реальный UI, P1 — редкое/сюжетное, P2 — сомнительное. */
export function priorityOf(verdict: Verdict): Priority | undefined {
  if (verdict.status !== "gap") return undefined;
  const text = verdict.candidate.template.toLowerCase();
  if (/BuildString|ShowNotification/i.test(verdict.candidate.mechanism)) return "P0";
  if (
    /\b(?:remaining|fragments found|capacity|unlocked|obtained|now available|key pieces|found)\b/.test(
      text,
    )
  ) {
    return "P0";
  }
  if (/\b(?:lvl|healing|level|currency|notification)\b/.test(text)) {
    return "P1";
  }
  return "P2";
}

function groupByIdentity(verdicts: Verdict[]): Verdict[] {
  const seen = new Set<string>();
  const out: Verdict[] = [];
  for (const verdict of verdicts) {
    const key = verdict.candidate.template.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(verdict);
  }
  return out;
}

export interface AuditOptions {
  dumpDir: string;
  managedDir: string;
  potPath: string;
  allDlls?: boolean;
  maxPerSource?: number;
}

export function auditRuntimeGaps(options: AuditOptions): RuntimeGapReport {
  const coverage = collectCoverage(options.potPath);
  const dump = scanDump(options.dumpDir);
  const dll = scanManaged(options.managedDir, options.allDlls ?? false);
  const max = options.maxPerSource ?? 0;
  const trim = (list: RuntimeCandidate[]): RuntimeCandidate[] =>
    max > 0 ? list.slice(0, max) : list;

  const all = [...trim(dump.candidates), ...trim(dll.candidates)];
  const verdicts = groupByIdentity(all.map((candidate) => classifyCandidate(candidate, coverage)));
  for (const verdict of verdicts) verdict.priority = priorityOf(verdict);

  // Причины шума сливаем из двух источников (примеры до 3 на причину).
  const noiseMap = new Map<string, NoiseTally>();
  for (const item of [...dump.noise, ...dll.noise]) {
    const acc = noiseMap.get(item.reason) ?? {
      reason: item.reason,
      count: 0,
      examples: [],
    };
    acc.count += item.count;
    for (const example of item.examples) {
      if (acc.examples.length < 3) acc.examples.push(example);
    }
    noiseMap.set(item.reason, acc);
  }
  const noise = noiseList(noiseMap);

  const covered = verdicts.filter((v) => v.status === "covered").length;
  const gap = verdicts.filter((v) => v.status === "gap").length;
  return {
    generated: new Date().toISOString().slice(0, 19).replace("T", " "),
    sources: {
      dump: {
        dir: options.dumpDir,
        files: dump.files,
        records: dump.records,
        candidates: dump.candidates.length,
        noise: dump.noise.reduce((sum, item) => sum + item.count, 0),
        skipped: dump.skipped,
      },
      dll: {
        dir: options.managedDir,
        assemblies: dll.assemblies,
        scanned: dll.scanned,
        candidates: dll.candidates.length,
        noise: dll.noise.reduce((sum, item) => sum + item.count, 0),
        skipped: dll.skipped,
      },
    },
    coverage: {
      potEntries: coverage.potAll.size,
      templates: coverage.templates.length,
      strings: coverage.strings.length,
    },
    counts: {
      candidates: verdicts.length,
      covered,
      gap,
      noise: noise.reduce((sum, item) => sum + item.count, 0),
    },
    verdicts,
    noise,
  };
}

function describeVerdictLines(verdict: Verdict): string[] {
  const c = verdict.candidate;
  const where =
    c.source === "dump"
      ? `${String(c.evidence.file)}:${String(c.evidence.pathId)} (${String(c.evidence.asset)})`
      : `сборка ${String(c.evidence.assembly)}`;
  const lines = [`### \`${c.template}\``, ""];
  lines.push(`- Механизм: ${c.mechanism}`);
  lines.push(`- Где: ${where}`);
  lines.push(`- Литерал: \`${c.literal.replace(/\n/g, "\\n").slice(0, 160)}\``);
  if (c.placeholders.length) {
    lines.push(
      `- Плейсхолдеры: ${c.placeholders.map((p) => `{${p.index}} ← ${p.source}`).join("; ")}`,
    );
  } else {
    lines.push("- Плейсхолдеры: нет (статическая строка)");
  }
  if (verdict.status === "covered") {
    lines.push(`- Покрытие: covered (${verdict.reason}) — ${verdict.note ?? ""}`);
  } else if (verdict.status === "gap") {
    lines.push(`- Покрытие: gap (${verdict.reason}) — ${verdict.note ?? ""}`);
  } else {
    lines.push(`- Покрытие: noise (${verdict.reason})`);
  }
  lines.push("");
  return lines;
}

/** Человекочитаемый отчёт (без эмодзи — правило публичных доков). */
export function renderReport(report: RuntimeGapReport, includeNoise = false): string {
  const lines: string[] = [];
  lines.push("# Аудит строк, собираемых в рантайме", "");
  lines.push(`Снимок: ${report.generated}`, "");
  lines.push("## Сводка", "");
  lines.push(
    `- Дамп: ${report.sources.dump.files} файлов, ${report.sources.dump.records} записей, ` +
      `${report.sources.dump.candidates} кандидатов, ${report.sources.dump.noise} noise ` +
      `(пропущено битых строк: ${report.sources.dump.skipped}).`,
  );
  lines.push(
    `- Сборки: ${report.sources.dll.assemblies} шт. (${report.sources.dll.scanned.join(", ")}), ` +
      `${report.sources.dll.candidates} кандидатов, ${report.sources.dll.noise} noise.`,
  );
  lines.push(
    `- Покрытие: POT ${report.coverage.potEntries}, шаблонов ${report.coverage.templates}, ` +
      `рантайм-строк ${report.coverage.strings}.`,
  );
  lines.push(
    `- Итог: candidates ${report.counts.candidates}, covered ${report.counts.covered}, ` +
      `gap ${report.counts.gap}, noise ${report.counts.noise}.`,
  );
  lines.push("");

  for (const priority of ["P0", "P1", "P2"] as const) {
    const gaps = report.verdicts.filter((v) => v.status === "gap" && v.priority === priority);
    lines.push(`## ${priority} — ${gaps.length}`, "");
    if (!gaps.length) {
      lines.push("Пусто.", "");
      continue;
    }
    for (const verdict of gaps) lines.push(...describeVerdictLines(verdict));
  }

  lines.push(`## covered — ${report.counts.covered}`, "");
  for (const verdict of report.verdicts.filter((v) => v.status === "covered")) {
    lines.push(
      `- \`${verdict.candidate.template}\` — ${verdict.reason}` +
        (verdict.note ? ` (${verdict.note})` : ""),
    );
  }
  lines.push("");

  lines.push(`## noise — ${report.counts.noise}`, "");
  if (!report.noise.length) {
    lines.push("Пусто.", "");
  } else {
    for (const item of report.noise) {
      lines.push(`- ${item.reason}: ${item.count}`);
      if (includeNoise) {
        for (const example of item.examples) lines.push(`  - \`${example}\``);
      }
    }
  }
  lines.push("");
  return lines.join("\n");
}

// ---------------------------------------------------------------- CLI

interface Cli {
  dumpDir: string;
  managedDir: string;
  potPath: string;
  allDlls: boolean;
  json: boolean;
  out: string | null;
  includeNoise: boolean;
  maxPerSource: number;
}

function defaultManagedDir(gameRoot: string | null): string {
  if (!gameRoot) return "";
  return join(gameRoot, GAME_DATA_FOLDER, "Managed");
}

function parseArgs(argv: string[]): Cli {
  const game = findGameDir();
  const cli: Cli = {
    dumpDir: join(ROOT, "tmp", "dump"),
    managedDir: defaultManagedDir(game),
    potPath: join(ROOT, "po", "template.pot"),
    allDlls: false,
    json: false,
    out: null,
    includeNoise: false,
    maxPerSource: 0,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--all-dlls") cli.allDlls = true;
    else if (arg === "--json") cli.json = true;
    else if (arg === "--include-noise") cli.includeNoise = true;
    else if (
      arg === "--dump" ||
      arg === "--managed" ||
      arg === "--game" ||
      arg === "--pot" ||
      arg === "--out" ||
      arg === "--max"
    ) {
      const value = argv[++i];
      if (value === undefined) throw new Error(`нет значения для ${arg}`);
      if (arg === "--dump") cli.dumpDir = resolve(value);
      else if (arg === "--managed") cli.managedDir = resolve(value);
      else if (arg === "--game") cli.managedDir = defaultManagedDir(resolve(value));
      else if (arg === "--pot") cli.potPath = resolve(value);
      else if (arg === "--out") cli.out = resolve(value);
      else {
        const n = Number(value);
        if (!Number.isInteger(n) || n < 0) throw new Error(`--max: ожидалось целое ≥ 0`);
        cli.maxPerSource = n;
      }
    } else if (arg.startsWith("--dump=")) cli.dumpDir = resolve(arg.slice(7));
    else if (arg.startsWith("--managed=")) cli.managedDir = resolve(arg.slice(10));
    else if (arg.startsWith("--game=")) cli.managedDir = defaultManagedDir(resolve(arg.slice(7)));
    else if (arg.startsWith("--pot=")) cli.potPath = resolve(arg.slice(6));
    else if (arg.startsWith("--out=")) cli.out = resolve(arg.slice(6));
    else if (arg.startsWith("--max=")) cli.maxPerSource = Number(arg.slice(6));
    else throw new Error(`неизвестный аргумент: ${arg}`);
  }
  return cli;
}

function main(argv: string[]): number {
  let cli: Cli;
  try {
    cli = parseArgs(argv);
  } catch (err) {
    console.error(`ERROR: ${(err as Error).message}\n\n${USAGE}`);
    return 0; // отчёт не блокирует пайплайн
  }

  if (!cli.managedDir) {
    console.error("WARN: папка Managed не найдена (игра не установлена?) — скан DLL пропущен");
  } else if (!existsSync(cli.managedDir)) {
    console.error(`WARN: нет папки Managed: ${cli.managedDir} — скан DLL пропущен`);
  }
  if (!existsSync(cli.dumpDir)) {
    console.error(`WARN: нет дампа: ${cli.dumpDir} — скан PlayMaker пропущен`);
  }

  const report = auditRuntimeGaps({
    dumpDir: cli.dumpDir,
    managedDir: cli.managedDir,
    potPath: cli.potPath,
    allDlls: cli.allDlls,
    maxPerSource: cli.maxPerSource,
  });

  if (cli.json) {
    console.log(JSON.stringify(report, null, 2));
    return 0;
  }
  const text = renderReport(report, cli.includeNoise);
  if (cli.out) {
    const part = `${cli.out}.part`;
    writeFileSync(part, `${text}\n`, "utf8");
    renameSync(part, cli.out);
    console.log(`отчёт: ${cli.out}`);
  } else {
    console.log(text);
  }
  return 0;
}

if (import.meta.filename === process.argv[1]) {
  process.exitCode = main(process.argv.slice(2));
}
