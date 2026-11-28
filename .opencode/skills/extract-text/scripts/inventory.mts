/**
 * inventory.mts — инвентарь переводимых строк из дампа Unity-ассетов.
 *
 * Порт «читающей» половины `extract-text/scripts/extractor.py` (поведение 1:1):
 * JSONL-дамп → плоский список строк с контекстом. YAML-писатель `extractor.py`
 * НЕ портируется (дерево `translations/` удалено), поэтому `_auto_triage` тоже
 * не нужен: он влиял только на YAML и статистику, а не на состав POT.
 *
 * Контракт элемента повторяет `scan_dump()` из `potgen.py` плюс провенанс:
 *   {text, speaker, richText, kind, source, idx, src}
 * kind: dlg (ANToolkit dialogues), bundle (PlayMaker line_X),
 *       spk (имя персонажа), set (settings_keys.display),
 *       raw (UI-строки raw_strings), fsm (FSM-переменные).
 * src: метка источника для POT (`#. src:`), см. `ItemSrc`.
 *
 * Дамп читается потоково (createReadStream + readline): 319 МБ в память
 * не грузятся. Разбор строки — `JSON.parse`, битые строки пропускаются
 * (как `iter_jsonl_objects`).
 *
 * Особенность: `path_id` — 64-битный Unity-хэш. `JSON.parse` округляет
 * числа > 2^53, поэтому идентификатор берётся из сырой строки регуляркой
 * и сравнивается как BigInt (в дампе есть 22 таких pid с диалогами).
 */
import { createReadStream, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

import {
  KNOWN_NON_SPEAKERS,
  isJsonLike,
  isSkipPrefix,
  isSpeechWithoutSpace,
  stripRich,
} from "../../pipeline-common/scripts/text_filters.mts";

/** Виды источника строки (совпадают с kind из potgen.py). */
export type ItemKind = "dlg" | "bundle" | "spk" | "set" | "raw" | "fsm";

/**
 * Провенанс строки: откуда она пришла в инвентарь (пишется в POT как
 * `#. src: <метка>`). Список фиксирован — это контракт, а не подсказка:
 *
 *   dialog           — структура диалогов ANToolkit (`dialogues[]`);
 *   bundle           — PlayMaker-бандл (`raw_strings` с `line_X`);
 *   field:<ИмяПоля>  — значение типизированного поля объекта (type tree);
 *   settings         — `settings_keys[].display` (ключи `Settings.*`);
 *   us               — автономная UI-строка из кучи `#US` .NET-сборки;
 *   raw:<TypeName>   — raw-скан объекта (Texture2D, AudioClip, …);
 *   global           — глобальные строки (сегодня инвентарь их НЕ читает).
 *
 * Метка описывает путь, которым строка ДОСТАВЛЕНА в POT, а не «где ещё она
 * встречается»: при дедупе побеждает первое вхождение (как у rich_text).
 * Политика отбора по провенансу — `docs/pot-provenance.md`.
 */
export type ItemSrc = "dialog" | "bundle" | "settings" | "us" | "global";

/** Метки без параметра (параметр — у `field:`/`raw:`). */
export const SRC_LABELS: readonly ItemSrc[] = ["dialog", "bundle", "settings", "us", "global"];

/** `field:<ИмяПоля>` / `raw:<TypeName>`: параметр — C#-идентификатор. */
const SRC_PARAM_RX = /^(?:field|raw):[A-Za-z_][A-Za-z0-9_]*$/;

/** Метка провенанса из фиксированного списка (с непустым параметром). */
export function isValidSrc(src: string): boolean {
  return SRC_LABELS.includes(src as ItemSrc) || SRC_PARAM_RX.test(src);
}

/** Одна строка инвентаря: ровно то, что читает `ctxt_of`/`render` в potgen. */
export interface InventoryItem {
  text: string;
  speaker: string;
  richText: string;
  kind: ItemKind;
  source: string;
  idx: number | null;
  /** Провенанс: путь, которым строка дошла до инвентаря. */
  src: string;
}

export interface InventoryStats {
  chunkFiles: number;
  summaryFiles: number;
}

export interface Inventory {
  items: InventoryItem[];
  stats: InventoryStats;
}

/** Строка дампа: объект JSONL (полей много, читаем только нужные). */
export type DumpRow = Record<string, unknown>;

interface DialogueEntry {
  text: string;
  speaker: string;
  richText: string;
}

interface PidGroup {
  pid: bigint;
  entries: DialogueEntry[];
}

/** Текст инвентаря вместе с провенансом (settings/raw-коллекции). */
interface SrcText {
  text: string;
  src: string;
}

// ---------------------------------------------------------------------------
// Python-совместимые строковые примитивы.
//
// Это не педантизм: POT сверяется байт-в-байт, а `str.strip()`/`isupper()`/
// `isalpha()` в CPython работают по Unicode-свойствам, которые JS-trim и
// JS-регистр покрывают не полностью (BOM, NEL, астральные символы).
// ---------------------------------------------------------------------------

/** Пробелы Python `str.strip()` (Unicode White_Space; BOM сюда НЕ входит). */
const PY_WS_RX =
  // eslint-disable-next-line no-control-regex -- \u001c-\u001f/\u0085 — пробелы в Python
  /^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+$/g;

/** `str.strip()` без аргументов. */
export function pyStrip(s: string): string {
  return s.replace(PY_WS_RX, "");
}

/** Длина в code points (Python `len`), а не в UTF-16 units. */
function cpLen(s: string): number {
  let n = 0;
  for (const _ of s) n += 1;
  return n;
}

/** Python `str.isalpha()` — свойство Alphabetic. */
function pyIsAlpha(s: string): boolean {
  return /^\p{Alphabetic}+$/u.test(s);
}

/** Python `str.isupper()` для одного символа. */
function pyIsUpperChar(ch: string): boolean {
  return /\p{Uppercase}/u.test(ch);
}

/** Python `str.islower()` для одного символа. */
function pyIsLowerChar(ch: string): boolean {
  return /\p{Lowercase}/u.test(ch);
}

/** Python `str.isupper()` для строки: есть заглавные, строчных нет. */
function pyIsUpper(s: string): boolean {
  let hasUpper = false;
  for (const ch of s) {
    if (pyIsLowerChar(ch)) return false;
    if (pyIsUpperChar(ch)) hasUpper = true;
  }
  return hasUpper;
}

/**
 * 2026-11-28 (BUG-0002): соседний кусок — продолжение реплики, разрезанной
 * по апострофу.
 *
 * Игра хранит `You're late!` как `You` + `re late!`, а рантайм ищет в
 * переводе ПОЛНУЮ фразу. Кусок — продолжение, если текущий текст не закончен
 * (`.!?…`) и следующий начинается со строчной ASCII-буквы. Через маркер
 * `line_`, путь, JSON и слово-спикер не склеиваем: это соседняя запись.
 */
/**
 * Однозначное сокращение после апострофа: `re`, `ll`, `ve`, `s`, `t`, `d`, `m`
 * и дальше граница слова. Отделяет `You're` от g-dropping (`wonderin' + you`)
 * и от разреза по пробелу (`skin + until`) — те не склеиваем (2026-11-28).
 */
function isContractionTail(next: string): boolean {
  const startsWord = (rest: string) => !rest || !/^\p{L}/u.test(rest);
  for (const tail of ["re", "ll", "ve"] as const) {
    if (next.slice(0, tail.length).toLowerCase() === tail && startsWord(next.slice(tail.length)))
      return true;
  }
  const first = next[0] ?? "";
  if ("stdm".includes(first)) return startsWord(next.slice(1));
  return false;
}

function apostropheJoinAllowed(current: string, nextRaw: string): boolean {
  const last = [...current].at(-1);
  if (!last || ".!?…".includes(last)) return false;
  const next = pyStrip(nextRaw);
  if (!isContractionTail(next)) return false;
  if (next.startsWith("line_") || isSkipPrefix(next) || isJsonLike(next)) return false;
  // Сам текущий текст — не маркер (`line_`), не путь и не Rich-разметка:
  // такие строки фильтр всё равно выбрасывает, склейка лишь съела бы куски.
  if (
    current.startsWith("line_") ||
    isSkipPrefix(current) ||
    current.includes("/") ||
    current.includes("\\") ||
    current.includes("<") ||
    current.includes(">") ||
    current.includes("Dialogue Preset")
  ) {
    return false;
  }
  // Идентификатор без пробелов (`Asuna.Dialogues.Dialogue`, `ApartmentIntro_…`).
  if (!current.includes(" ") && (current.includes(".") || current.includes("_"))) return false;
  if (next.includes("/") || next.includes("\\") || next.includes("<") || next.includes(">")) {
    return false;
  }
  // Одно слово без пробела — спикер или техническая метка, не продолжение.
  if (!next.includes(" ") && (pyIsAlpha(next) || !isSpeechWithoutSpace(next))) return false;
  return true;
}

/**
 * 2026-11-28 (BUG-0002): с каких строк может начинаться склейка.
 *
 * Реплика живёт между маркером `line_X` и спикером: сначала служебное слово
 * (`Confident`, `InviteCypher`), затем текст (иногда из кусков), затем имя
 * спикера и метаданные. Помечаем все контент-токены блока, а не только первый,
 * иначе терялась вторая реплика блока (`The "Hhh" is …` + `Relax, this…`).
 * Блок заканчивается на пути/JSON/идентификаторе (`Asuna.…`) и на спикере —
 * одиночном слове с заглавной ПОСЛЕ первого текста. Один проход, без поиска
 * назад: иначе на больших raw-кучах выходит O(n²).
 */
function dialogueJoinPositions(rawAll: unknown[]): boolean[] {
  const flags = Array.from({ length: rawAll.length }, () => false);
  let inBlock = false;
  let seenText = false;
  for (let i = 0; i < rawAll.length; i += 1) {
    const s = typeof rawAll[i] === "string" ? pyStrip(rawAll[i] as string) : "";
    if (s.startsWith("line_")) {
      inBlock = true;
      seenText = false;
      continue;
    }
    if (!inBlock || !s) continue;
    if (
      isSkipPrefix(s) ||
      s.includes("/") ||
      s.includes("\\") ||
      isJsonLike(s) ||
      (!s.includes(" ") && (s.includes(".") || s.includes("_")))
    ) {
      inBlock = false;
      continue;
    }
    // Спикер — одиночное слово с заглавной после текста; до текста такое
    // слово — голова фрагмента (`She`, `Don`), её склеиваем.
    const first = [...s][0];
    const singleCap = !s.includes(" ") && pyIsAlpha(s) && pyIsUpperChar(first);
    if (singleCap && seenText) {
      inBlock = false;
      continue;
    }
    flags[i] = true;
    if (s.includes(" ") || isSpeechWithoutSpace(s)) seenText = true;
  }
  return flags;
}

/** Сравнение строк по code points (порядок Python `str`, не UTF-16). */
export function compareCodePoints(a: string, b: string): number {
  const ai = a[Symbol.iterator]();
  const bi = b[Symbol.iterator]();
  for (;;) {
    const x = ai.next();
    const y = bi.next();
    if (x.done && y.done) return 0;
    if (x.done) return -1;
    if (y.done) return 1;
    const cx = x.value.codePointAt(0) as number;
    const cy = y.value.codePointAt(0) as number;
    if (cx !== cy) return cx < cy ? -1 : 1;
  }
}

function asString(v: unknown): string {
  return typeof v === "string" ? v : "";
}

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function asRecord(v: unknown): DumpRow | null {
  return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as DumpRow) : null;
}

// ---------------------------------------------------------------------------
// Фильтры extractor.py
// ---------------------------------------------------------------------------

/** `_BUNDLE_HASH_RX`: убирает переменный хвост имени бандла. */
const BUNDLE_HASH_RX = /_(?:assets|scenes)_all_[a-f0-9]+$/;

/** Короткое стабильное имя бандла (без хэша). */
export function bundleShortName(assetName: string): string {
  return assetName.replace(BUNDLE_HASH_RX, "");
}

/** `_NAMED_COLOR_RX`: `<color=perversion>` (Python `\w` — Unicode). */
const NAMED_COLOR_RX = /<color=([\p{L}\p{N}_]+)>/gu;

/** `_resolve_named_colors`: имена цветов → hex из `color_parser_list`. */
export function resolveNamedColors(s: string, colors: ReadonlyMap<string, string>): string {
  return s.replace(NAMED_COLOR_RX, (m, name: string) => {
    const hex = colors.get(name);
    return hex === undefined ? m : `<color=${hex}>`;
  });
}

/** Паттерны отладочного/технического текста из `_is_ui_string`. */
const CODE_PATTERNS = [
  "must be",
  "is out of",
  "doesn't",
  "not found",
  "not initialized",
  "not null",
  "is null",
  "is empty",
  "must not",
  "is bigger",
  "is smaller",
  "is invalid",
  "is unknown",
  "size of",
  "count is",
  "range of",
  "index ",
  "array",
  "function ",
  "parameter",
  "argument",
  "exception",
  "error:",
  "warning:",
  "origins",
  "properties",
  "serializ",
  "deserializ",
  "callback",
  "steam",
] as const;

/**
 * Паттерны, которые в обычной речи — норма («Don't get in our way.»,
 * «This is not what I wanted.»), а в сообщении кода — признак шума. Поэтому
 * проверяются только у строк без пробелов (2026-11-27).
 */
const CODE_PATTERNS_NO_SPACE = ["is not ", "don't ", "cannot ", "handles", "unity"] as const;

/** Расширения файлов/ассетов: длинная строка с таким хвостом — не проза. */
const ASSET_EXTENSIONS = [
  ".png",
  ".jpg",
  ".jpeg",
  ".tga",
  ".psd",
  ".tif",
  ".asset",
  ".mat",
  ".prefab",
  ".fbx",
  ".anim",
  ".controller",
  ".overridecontroller",
  ".wav",
  ".mp3",
  ".ogg",
  ".opus",
  ".bytes",
  ".txt",
  ".json",
  ".xml",
  ".cs",
  ".dll",
  ".shader",
  ".spriteatlas",
  ".resS",
  ".ress",
  ".shadervariants",
  ".mixer",
  ".playable",
  ".mask",
  ".physicmaterial",
  ".fontsettings",
  ".guiskin",
] as const;

/** Части моделей, которые в скобках — техника, а не название вещи. */
const BODY_PART_PARENS = new Set([
  "torso",
  "leg back",
  "leg front",
  "arm back",
  "arm front",
  "dick",
  "left hand",
  "right hand",
  "blarm",
  "blleg",
  "buarm",
  "bugle",
  "bshoulder",
  "flarm",
  "flleg",
  "fshoulder",
  "fuarm",
  "fuleg",
]);

/**
 * Длинная строка (свыше 50 code points) — проза, если в ней есть пробелы,
 * граница предложения (`.!?…` + пробел/конец; точка версии `0.3 - …` сюда НЕ
 * попадает) и строчные буквы. Имена ассетов/файлов отсекаются отдельно:
 * расширение, `_`, хвостовой номер копии `(N)`.
 */
function isProse(s: string): boolean {
  if (!s.includes(" ")) return false;
  if (!/[.!?…](?:\s|$)/.test(s)) return false;
  return /\p{Lowercase}/u.test(s);
}

function looksLikeAssetName(s: string): boolean {
  const lower = s.toLowerCase();
  if (ASSET_EXTENSIONS.some((ext) => lower.endsWith(ext.toLowerCase()))) return true;
  if (s.includes("_")) return true;
  // Хвост `[008490]` — маркер аудио/ассета (AssetRipper/SFX), не текст.
  if (/\[\d{3,}\]/.test(s)) return true;
  return /\(\d+\)\s*$/.test(s);
}

/**
 * Скобки — техника? Отсекаем только заведомо неречевое содержимое:
 * `(TMP)`, `(1)`, `(UnityEngine.X)`, `(Torso)`, `(pivot)`, `(world units)`.
 * Названия вещей (`(Black)`, `(Furry)`, `(Up)`) и обычные уточнения
 * (`(north lift)`) проходят.
 */
function hasTechnicalParens(s: string): boolean {
  for (const m of s.matchAll(/\(([^()]*)\)/g)) {
    const inner = m[1].trim();
    if (!inner) return true;
    if (/^[0-9\s,.+-]*$/.test(inner)) return true;
    if (inner.length >= 2 && /^[A-Z0-9_\s]+$/.test(inner)) return true;
    if (/[._|\\/,;]/.test(inner)) return true;
    const low = inner.toLowerCase();
    if (BODY_PART_PARENS.has(low)) return true;
    if (low === "clone" || low === "instance" || low === "pivot" || low === "px") return true;
    if (low.startsWith("world units") || low.startsWith("set by")) return true;
  }
  return false;
}

const ASSET_STATES = new Set([
  "Normal",
  "Highlighted",
  "Pressed",
  "Selected",
  "Disabled",
  "Active",
]);
const UI_REJECT_NAMES = new Set(["FSM", "FSMs", "GUID", "Data"]);

/**
 * Похоже ли `raw_string` на UI-лейбл (`_is_ui_string`, 1:1).
 *
 * Строгий фильтр от Steamworks/Unity-шума; киберпанк-текст (█ ▓ ▒ ░)
 * остаётся, если проходит шаблоны.
 */
/**
 * Поля, которые заведомо содержат текст для игрока, а не шум.
 *
 * Для них не работают эвристики «длиннее 50 символов» и «точка + заглавная»:
 * описания одежды/предметов и подсказки галереи — это предложения.
 * Замер 2026-11-24: 11 `Description` и 5 `UnlockHint` не попадали в POT.
 */
const TEXT_FIELDS = new Set([
  "Description",
  "UnlockHint",
  "m_text",
  "DisplayName",
  "UseText",
  "TakenFromInventoryText",
]);

/**
 * UI-поля `strings.*`, которые читаются НАПРЯМУЮ, без `isUiString`: в них по
 * определению лежит текст игрока (описания предметов, подсказки галереи,
 * цели квестов, подписи интерфейса). Фильтр эвристик к ним не применяется —
 * только отсев служебных значений (`isUiFieldText`).
 */
const UI_FIELDS = new Set([
  "Description",
  "DefaultDisplayName",
  "UnlockHint",
  "DisplayName",
  "Name",
  "m_text",
  "UseText",
  "TakenFromInventoryText",
]);

/**
 * Служебное значение UI-поля: пустое, одиночная буква, чистые цифры/версия
 * (`0.2`), Lorem ipsum-заглушка. Всё остальное — текст игрока.
 */
function isUiFieldText(s: string): boolean {
  if (cpLen(s) < 2) return false;
  if (/^[0-9.,%+\-\s]+$/.test(s)) return false;
  if (/lorem ipsum/i.test(s)) return false;
  return true;
}

/**
 * Метка провенанса для названия предмета: в raw-куче игры оно стоит сразу за
 * своим id `Apl_<…>`. Метка синтетическая (не имя поля type tree) — она
 * отличает такие строки от `field:Name`, который политика отбора исключает
 * как имя объекта/анимации.
 */
export const ITEM_NAME_SRC = "field:ItemName";

/**
 * Идентификатор с точками (C#-поле, состояние Animator, ключ конфига), а НЕ
 * предложение. Сужение 2026-11-27: раньше отклонялась любая строка с точкой,
 * где в первых 5 code points есть заглавная, — из-за этого терялось ~460
 * предложений («Look for keys.», «Meet Nova in the bathroom.»).
 *
 * Идентификатор — это:
 * - известный префикс состояния (`Base Layer.`, `Camera.`, `Picture Flash.*`)
 *   или суффикс `*.New State`;
 * - строка без пробелов с точкой (`Namespace.Field`, `Song.theme`);
 * - ключ галереи `Pinup_0.2_…` (имя пинапа, а не подпись);
 * - отражённое имя сборки (`Asuna.UI.TabMenu, Assembly-CSharp`).
 *
 * Общего правила «точка + заглавная» здесь НЕТ намеренно: оно снимает живой
 * текст со случайным хвостом (`You're disappointed.C`,
 * `Ooh, they have the newer model m.ASS.aGE chairs here!`) — такие строки уже
 * стоят в POT и переведены, дифф обязан остаться аддитивным.
 */
function isDotIdentifier(s: string): boolean {
  if (!s.includes(".") || s.startsWith(".")) return false;
  for (const prefix of ["Base Layer.", "Camera.", "Picture Flash."]) {
    if (s.startsWith(prefix)) return true;
  }
  if (s.endsWith(".New State")) return true;
  if (s.startsWith("Pinup_")) return true;
  if (/, (Assembly-CSharp|UnityEngine|UnityEngine\.UI)$/.test(s)) return true;
  return !s.includes(" ");
}

export function isUiString(s: string, trusted = false): boolean {
  const len = cpLen(s);
  // Нижняя граница — 2 code points. Верхняя: у обычных строк 50 (историческая
  // защита от Steamworks/Unity-шума), у доверенных полей 500. С 2026-11-27
  // длиннее 50 пропускается проза (пробелы + .!?… + строчные), а имена
  // ассетов отсекаются по расширению, `_` и `(N)`.
  if (!s || len < 2) return false;
  // Верхней границы нет: длины не ограничиваем (2026-11-28, решение владельца).
  // Ассеты/шум отсекаются качественными признаками ниже.
  if (!trusted && looksLikeAssetName(s)) return false;

  const chars = [...s];
  // Свойства шейдеров/Unity: подчёркивание + заглавная.
  if (s.startsWith("_") && len > 2 && pyIsUpperChar(chars[1])) return false;
  // GUID и чистый hex.
  if (/^[0-9a-f]{8}-[0-9a-f]{4}/i.test(s)) return false;
  if (/^[0-9a-fA-F]+$/.test(s) && len > 6) return false;
  // Отладочные сообщения: сильные паттерны — всегда, речевые («don't»,
  // «is not», «handles», «unity») — только у строк без пробелов.
  const lower = s.toLowerCase();
  for (const pat of CODE_PATTERNS) {
    if (lower.includes(pat)) return false;
  }
  if (!s.includes(" ")) {
    for (const pat of CODE_PATTERNS_NO_SPACE) {
      if (lower.includes(pat)) return false;
    }
  }
  // C#-имена полей с точками (Namespace.Field, Base Layer.Idle) и состояния
  // Animator/камеры. Сужено 2026-11-27: предложение с точкой («Look for keys.»)
  // — текст игрока, отклоняется только идентификатор.
  if (!trusted && isDotIdentifier(s)) return false;
  if (!trusted && (s.includes("<") || s.includes(">"))) return false;
  if (!trusted && (s.includes("{") || s.includes("}"))) return false;
  if (!trusted && hasTechnicalParens(s)) return false;
  // Пути и файлы.
  if (s.startsWith("actions/") || s.startsWith("expressions/") || s.startsWith("Textures/")) {
    return false;
  }
  if (s.includes("/") && s.includes("\\")) return false;
  if (s.endsWith(".cs") || s.endsWith(".dll") || s.endsWith(".json")) return false;
  // Имена состояний анимаций/ассетов.
  if (ASSET_STATES.has(s)) return false;

  // ALL CAPS с гласными = кнопка (BACK, HIDE, SKIP, LOG, OPTIONS).
  if (pyIsUpper(s) && len >= 2 && len <= 25) return [..."AEIOU"].some((v) => s.includes(v));
  // Многословный лейбл (New Game, Dialogue Log, LOAD GAME).
  if (s.includes(" ")) return true;
  // Короткий PascalCase без пробела (Back, Continue, Skip, Resume).
  if (pyIsUpperChar(chars[0]) && chars.slice(1).some(pyIsLowerChar) && len >= 2 && len <= 15) {
    return !UI_REJECT_NAMES.has(s);
  }
  return false;
}

// ---------------------------------------------------------------------------
// Аккумулятор: один проход по дампу собирает всё, что нужно potgen.
// ---------------------------------------------------------------------------

/** Верхнеуровневый `path_id` из сырой строки (BigInt-точность). */
const PID_RX = /(?<!\\)"path_id"\s*:\s*(-?\d+)/;

function pathIdOf(rawLine: string, obj: DumpRow): { raw: string; value: bigint } | null {
  if (!("path_id" in obj)) return null;
  const m = PID_RX.exec(rawLine);
  if (m) {
    const value = BigInt(m[1]);
    return { raw: value.toString(), value };
  }
  const v = obj.path_id;
  if (typeof v === "number" && Number.isFinite(v)) return { raw: String(v), value: BigInt(v) };
  return null;
}

function dedupeKey(text: string, speaker: string): string {
  return JSON.stringify([text, speaker]);
}

/**
 * Индекс «значение → имя типизированного поля» для одной строки дампа.
 *
 * `strings` — скалярные строковые поля объекта (m_Name, DisplayName, m_text…),
 * `fields` — остальные поля, включая массивы строк (`m_AtlasTags`, списки).
 * Ключи сортируются (в дампе они уже отсортированы генератором): при
 * совпадении значения в двух полях побеждает первое по имени — так метка
 * стабильна и совпадает в TS и Rust.
 */
function typedFieldIndex(obj: DumpRow): Map<string, string> {
  const index = new Map<string, string>();
  const add = (name: string, value: unknown): void => {
    if (typeof value !== "string" || index.has(value)) return;
    index.set(value, `field:${name}`);
  };
  const strings = asRecord(obj.strings);
  if (strings) {
    for (const name of Object.keys(strings).sort(compareCodePoints)) add(name, strings[name]);
  }
  const fields = asRecord(obj.fields);
  if (fields) {
    for (const name of Object.keys(fields).sort(compareCodePoints)) {
      const value = fields[name];
      if (Array.isArray(value)) for (const item of value) add(name, item);
    }
  }
  return index;
}

/** Накопитель строк дампа. Тесты кормят его объектами напрямую. */
export class DumpScanner {
  private readonly dialogues = new Map<string, PidGroup>();
  private readonly bundles = new Map<string, DialogueEntry[]>();
  private readonly bundleSeen = new Set<string>();
  private readonly settings = new Map<string, SrcText[]>();
  private readonly chunkUi = new Map<string, SrcText[]>();
  /** Первое (лучшее) вхождение UI-строки: чей ассет, номер элемента, доверен ли. */
  private readonly uiSeen = new Map<string, { asset: string; index: number; trusted: boolean }>();
  private readonly fsm = new Map<string, string[]>();
  private readonly fsmLocalSeen = new Map<string, Set<string>>();
  private readonly fsmGlobalSeen = new Set<string>();
  private readonly colors = new Map<string, string>();

  /** Одна строка чанка (`level*.jsonl`, `bundle_*.jsonl`, `resources.jsonl`). */
  addChunkRow(obj: DumpRow, rawLine: string): void {
    this.collectColors(obj);
    this.collectDialogues(obj, rawLine);
    this.collectBundle(obj);
    this.collectChunkUi(obj);
    this.collectFsm(obj);
  }

  /** Одна строка `summaries.jsonl` (`stem` — имя ассета из строки). */
  addSummaryRow(obj: DumpRow, stem: string): void {
    const seen = new Set<string>();
    const entries: SrcText[] = [];
    // DLL-строка несёт два разных потока в одном `settings_keys`:
    // ключи `Settings.*` (подпись синтезирована из имени) и автономные
    // UI-строки из кучи `#US` (там `key === display`). Различаем по ключу.
    const dotnet = asString(obj.format) === "dotnet_us_heap";
    for (const raw of asArray(obj.settings_keys)) {
      const sk = asRecord(raw);
      if (!sk) continue;
      // Python: display.strip().strip("\x00") — сначала пробелы, затем NUL.
      // eslint-disable-next-line no-control-regex -- NUL-обрезка как в extractor.py
      const text = pyStrip(asString(sk.display)).replace(/^\u0000+|\u0000+$/g, "");
      if (!text || seen.has(text) || text.includes("\u0000")) continue;
      seen.add(text);
      const key = asString(sk.key);
      entries.push({ text, src: dotnet && !key.startsWith("Settings.") ? "us" : "settings" });
    }
    if (entries.length) this.settings.set(stem, entries);
  }

  /** Собрать итоговый инвентарь в порядке `scan_dump()` из potgen.py.
   *
   * `stats` здесь — заглушка: реальные счётчики файлов проставляет `scanDump`
   * после обхода (тесты кормят сканер объектами напрямую и статистика им
   * не нужна). Не читать `stats` у результата `finish()` без `scanDump`.
   */
  finish(): Inventory {
    const items: InventoryItem[] = [];

    const pidGroups = [...this.dialogues.values()].sort((a, b) =>
      a.pid < b.pid ? -1 : a.pid > b.pid ? 1 : 0,
    );
    for (const group of pidGroups) {
      group.entries.forEach((e, idx) => {
        items.push({
          text: e.text,
          speaker: e.speaker,
          richText: resolveNamedColors(e.richText, this.colors),
          kind: "dlg",
          source: group.pid.toString(),
          idx,
          src: "dialog",
        });
      });
    }

    for (const asset of [...this.bundles.keys()].sort(compareCodePoints)) {
      const entries = this.bundles.get(asset) as DialogueEntry[];
      entries.forEach((e, idx) => {
        items.push({
          text: e.text,
          speaker: e.speaker,
          richText: resolveNamedColors(e.richText, this.colors),
          kind: "bundle",
          source: bundleShortName(asset),
          idx,
          src: "bundle",
        });
      });
    }

    // Спикеры: порядок первого появления среди диалогов, затем бандлов.
    // Провенанс имени — источник первого появления (dialog или bundle).
    const seenSpeakers = new Set<string>();
    const speakers: string[] = [];
    const speakerSrc = new Map<string, string>();
    const groups = [...this.dialogues.values()].map((g) => g.entries);
    const sources: Array<[DialogueEntry[], string]> = [
      ...groups.map((g): [DialogueEntry[], string] => [g, "dialog"]),
      ...[...this.bundles.values()].map((g): [DialogueEntry[], string] => [g, "bundle"]),
    ];
    for (const [group, src] of sources) {
      for (const e of group) {
        const sp = pyStrip(e.speaker);
        if (sp && !seenSpeakers.has(sp)) {
          seenSpeakers.add(sp);
          speakers.push(sp);
          speakerSrc.set(sp, src);
        }
      }
    }
    for (const sp of speakers) {
      items.push({
        text: sp,
        speaker: "",
        richText: "",
        kind: "spk",
        source: sp,
        idx: null,
        src: speakerSrc.get(sp) ?? "dialog",
      });
    }

    for (const source of [...this.settings.keys()].sort(compareCodePoints)) {
      (this.settings.get(source) as SrcText[]).forEach((entry, idx) => {
        items.push({
          text: entry.text,
          speaker: "",
          richText: "",
          kind: "set",
          source,
          idx,
          src: entry.src,
        });
      });
    }

    for (const asset of [...this.chunkUi.keys()].sort(compareCodePoints)) {
      const entries = this.chunkUi.get(asset) as SrcText[];
      entries.forEach((entry, idx) => {
        items.push({
          text: entry.text,
          speaker: "",
          richText: "",
          kind: "raw",
          source: asset,
          idx,
          src: entry.src,
        });
      });
    }

    for (const asset of [...this.fsm.keys()].sort(compareCodePoints)) {
      const entries = this.fsm.get(asset) as string[];
      entries.forEach((text, idx) => {
        // FSM-строки — значения типизированного поля `fsm` (type tree).
        items.push({
          text,
          speaker: "",
          richText: "",
          kind: "fsm",
          source: asset,
          idx,
          src: "field:fsm",
        });
      });
    }

    // Карта цветов наполняется ПО МЕРЕ сканирования, а `richText` разворачивался
    // в момент добавления. Значит объект, встреченный РАНЬШЕ своего
    // `color_parser_list`, остался бы с именованным цветом (`<color=perversion>`),
    // который TMP не понимает → потеря цвета, зависящая от порядка файлов.
    // Второй проход по готовому списку убирает эту зависимость (Rust-эталон
    // делает так же: `finish()` после полного скана). Идемпотентно: hex-значение
    // повторно не меняется (проверено 2026-11-23).
    for (const item of items) {
      if (item.richText) item.richText = resolveNamedColors(item.richText, this.colors);
    }

    return { items, stats: { chunkFiles: 0, summaryFiles: 0 } };
  }

  private collectColors(obj: DumpRow): void {
    const cpl = asRecord(obj.color_parser_list);
    if (!cpl) return;
    for (const [name, hex] of Object.entries(cpl)) {
      if (typeof hex === "string") this.colors.set(name, hex);
    }
  }

  private collectDialogues(obj: DumpRow, rawLine: string): void {
    const raw = asArray(obj.dialogues);
    if (!raw.length) return;
    const pid = pathIdOf(rawLine, obj);
    if (!pid) return;

    let group = this.dialogues.get(pid.raw);
    if (!group) {
      group = { pid: pid.value, entries: [] };
      this.dialogues.set(pid.raw, group);
    }

    // `seen` в extractor.py живёт в пределах ОДНОГО объекта дампа:
    // одинаковые (text, speaker) в разных строках одного path_id не дедупятся.
    const seen = new Set<string>();
    for (const rawEntry of raw) {
      const d = asRecord(rawEntry);
      if (!d) continue;
      const text = pyStrip(asString(d.text));
      if (!text) continue;
      const speaker = pyStrip(asString(d.speaker));
      const key = dedupeKey(text, speaker);
      if (seen.has(key)) continue;
      seen.add(key);
      group.entries.push({ text, speaker, richText: pyStrip(asString(d.rich_text)) });
    }
  }

  private collectBundle(obj: DumpRow): void {
    const asset = asString(obj.asset);
    if (!asset.startsWith("bundle_")) return;
    let entries = this.bundles.get(asset);
    if (!entries) {
      entries = [];
      this.bundles.set(asset, entries);
    }

    const all = asArray(obj.raw_strings);
    if (!all.length) return;
    const rs = all.filter((s): s is string => typeof s === "string");
    // Признак PlayMaker-бандла: в raw есть ключи line_X. Арт/аудио-бандлы
    // отсекаются здесь, иначе их имена попали бы в POT как диалоги.
    if (!rs.some((s) => s.startsWith("line_"))) return;

    const strings = asRecord(obj.strings);
    const objName = strings ? asString(strings.m_Name) : "";

    let i = 0;
    while (i < rs.length) {
      const s = pyStrip(rs[i]);

      if (isSkipPrefix(s) || s === objName) {
        i += 1;
        continue;
      }
      // «Речь без пробела» проверяем на тексте без TMP-тегов (2026-11-27).
      const probe = stripRich(s);
      if (!probe.includes(" ")) {
        if (!isSpeechWithoutSpace(probe)) {
          i += 1;
          continue;
        }
      } else if (cpLen(probe) <= 3) {
        i += 1;
        continue;
      }
      if (isJsonLike(s)) {
        i += 1;
        continue;
      }

      // 2026-11-28 (BUG-0002): доклеить куски, разрезанные по апострофу.
      let text = s;
      while (i + 1 < rs.length && apostropheJoinAllowed(text, rs[i + 1])) {
        i += 1;
        text += `'${pyStrip(rs[i])}`;
      }

      const clean = stripRich(text);
      if (!clean || cpLen(clean) < 2) {
        i += 1;
        continue;
      }

      // rich_text — исходная строка с тегами (в potgen.py — если s != clean).
      const richText = text !== clean ? text : "";

      let speaker = "";
      if (i + 1 < rs.length) {
        const ns = pyStrip(rs[i + 1]);
        const first = [...ns][0] ?? "";
        if (
          ns &&
          !isSkipPrefix(ns) &&
          !ns.startsWith("line_") &&
          ns !== objName &&
          !ns.includes(" ") &&
          pyIsUpperChar(first) &&
          pyIsAlpha(ns) &&
          !KNOWN_NON_SPEAKERS.has(ns)
        ) {
          speaker = ns;
          i += 1;
        }
      }

      const key = dedupeKey(clean, speaker);
      if (!this.bundleSeen.has(key)) {
        this.bundleSeen.add(key);
        entries.push({ text: clean, speaker, richText });
      }
      i += 1;
    }
  }

  private collectChunkUi(obj: DumpRow): void {
    const asset = asString(obj.asset) || "unknown";
    let entries = this.chunkUi.get(asset);
    if (!entries) {
      entries = [];
      this.chunkUi.set(asset, entries);
    }

    // Типизированные поля объекта: если raw-скан нашёл значение поля
    // (type tree), провенанс точнее — `field:<ИмяПоля>`, а не `raw:<Type>`.
    // Индекс строится один раз на объект: лейбл нужен ДО фильтра, потому что
    // доверенные текстовые поля (описания, подсказки) не режутся эвристиками.
    const typeName = asString(obj.type) || "unknown";
    let typedFields: Map<string, string> | null = null;
    const labelOf = (text: string): string => {
      typedFields ??= typedFieldIndex(obj);
      return typedFields.get(text) ?? `raw:${typeName}`;
    };

    // Дедуп глобальный (на весь дамп): один и тот же лейбл из разных сцен
    // даёт одну запись. Для перевода это верно (текст один), но `source`
    // останется первым ассетом, где строка встретилась.
    const rawAll = asArray(obj.raw_strings);
    const joinPositions = dialogueJoinPositions(rawAll);
    let i = 0;
    while (i < rawAll.length) {
      const raw = rawAll[i];
      if (typeof raw !== "string") {
        i += 1;
        continue;
      }
      const first = pyStrip(raw);
      if (!first || first.includes("\u0000")) {
        i += 1;
        continue;
      }
      // 2026-11-28 (BUG-0002): доклеить куски, разрезанные по апострофу
      // («You» + «re late!» → «You're late!»): в POT нужна ПОЛНАЯ фраза,
      // её ищет рантайм. И только для текста реплики — он стоит за маркером
      // `line_X` (между ними бывают служебные строки); иначе склеивались бы
      // соседние поля FSM/ассетов (проверено на дампе: без гейта 29 752
      // ложные склейки, с ним — единицы).
      const head = i;
      const afterLine = joinPositions[i];
      let joined: string | null = null;
      while (afterLine && i + 1 < rawAll.length) {
        const nextRaw = rawAll[i + 1];
        const next = typeof nextRaw === "string" ? pyStrip(nextRaw) : "";
        if (!apostropheJoinAllowed(joined ?? first, next)) break;
        i += 1;
        joined = `${joined ?? first}'${next}`;
      }
      const s = joined ?? first;
      // Название предмета опознаётся СТРУКТУРНО: в базе предметов оно идёт
      // сразу за своим id `Apl_<…>`. Это факт о данных, а не «похоже на имя»,
      // поэтому доверяем и скобкам («Leather Skirt (Black)»), и длине.
      // Сосед берётся ДО склейки: иначе `Apl_<id>` + название предмета
      // потеряли бы структурную пару.
      const rawPrev = head > 0 ? rawAll[head - 1] : "";
      const prev = typeof rawPrev === "string" ? pyStrip(rawPrev) : "";
      // Только MonoBehaviour: у Sprite в кучу попадают соседние, но чужие строки
      // (имя атласа, обрывок) — там пара `Apl_` + строка ничего не значит.
      const itemName = typeName === "MonoBehaviour" && prev.startsWith("Apl_");
      // Поля с текстом для игрока (описания, подсказки) не режем эвристиками.
      const label = itemName ? ITEM_NAME_SRC : labelOf(s);
      const trusted =
        itemName || (label.startsWith("field:") && TEXT_FIELDS.has(label.slice("field:".length)));
      // Дедуп с приоритетом провенанса: обычную строку берём только из первого
      // вхождения, а доверенное (название предмета, текстовое поле) ПОДНИМАЕТ
      // метку уже добавленной строки. Иначе строку съедал бы Texture2D/Sprite
      // (политика такие метки исключает) — и предмет выпадал бы из POT.
      // Правило не зависит от порядка: доверенная метка побеждает всегда.
      if (!isUiString(s, trusted)) {
        i += 1;
        continue;
      }
      this.addUiEntry(asset, entries, s, label, trusted);
      i += 1;
    }

    // Типизированные UI-поля читаем НАПРЯМУЮ. Значение, которое уже пришло
    // raw-сканом, повторно не добавляем (addUiEntry поднимет метку, если она
    // была ассетной); остальное — текст игрока по контракту поля.
    const strings = asRecord(obj.strings);
    if (strings) {
      for (const name of Object.keys(strings).sort(compareCodePoints)) {
        if (!UI_FIELDS.has(name)) continue;
        const value = strings[name];
        if (typeof value !== "string") continue;
        const text = pyStrip(value);
        if (!text || text.includes("\u0000") || !isUiFieldText(text)) continue;
        this.addUiEntry(asset, entries, text, `field:${name}`, true);
      }
    }
  }

  /**
   * Добавить UI-строку с учётом дедупа и приоритета провенанса.
   *
   * Одна и та же строка встречается в разных объектах (Texture2D, Sprite,
   * MonoBehaviour, PlayMaker). В POT нужна одна запись, но метка должна быть
   * самой информативной: доверенная (`field:ItemName`, текстовое поле) бьёт
   * ассетную (`raw:Texture2D`), иначе политика отбора исключит строку вместе
   * с ассетом. Доверенная метка побеждает независимо от порядка обхода.
   */
  private addUiEntry(
    asset: string,
    entries: SrcText[],
    text: string,
    src: string,
    trusted: boolean,
  ): void {
    const seen = this.uiSeen.get(text);
    if (seen) {
      if (!trusted || seen.trusted) return;
      seen.trusted = true;
      const stored = this.chunkUi.get(seen.asset)?.[seen.index];
      if (stored) stored.src = src;
      return;
    }
    this.uiSeen.set(text, { asset, index: entries.length, trusted });
    entries.push({ text, src });
  }

  private collectFsm(obj: DumpRow): void {
    const asset = asString(obj.asset) || "unknown";
    let local = this.fsmLocalSeen.get(asset);
    if (!local) {
      local = new Set();
      this.fsmLocalSeen.set(asset, local);
    }
    let entries = this.fsm.get(asset);
    if (!entries) {
      entries = [];
      this.fsm.set(asset, entries);
    }

    for (const raw of asArray(obj.fsm_strings)) {
      const s = typeof raw === "string" ? pyStrip(raw) : "";
      if (!s || local.has(s) || this.fsmGlobalSeen.has(s) || s.includes("\u0000")) continue;
      local.add(s);
      this.fsmGlobalSeen.add(s);
      entries.push(s);
    }
  }
}

// ---------------------------------------------------------------------------
// Файловый слой
// ---------------------------------------------------------------------------

/** Имена файлов в порядке обхода: без регистра (Windows), ничьи — по code points.
 *
 * Это НЕ `sorted()` Python для смешанного регистра (`B.jsonl` < `a.jsonl`
 * в Python), а порядок как у файловой системы Windows. Важно только для
 * «первое вхождение побеждает» (дедуп бандлов, порядок спикеров); на реальном
 * дампе POT совпадает с Python-версией байт-в-байт (проверено 2026-11-21).
 */
function compareFileNames(a: string, b: string): number {
  const na = a.toLowerCase();
  const nb = b.toLowerCase();
  if (na !== nb) return na < nb ? -1 : 1;
  return compareCodePoints(a, b);
}

/** Все JSONL-чанки: `<dump>/*.jsonl` без `summaries.jsonl`. */
export function findChunks(dumpDir: string): string[] {
  const names = readdirSync(dumpDir, { withFileTypes: true })
    .filter((d) => d.isFile() && d.name.endsWith(".jsonl") && d.name !== "summaries.jsonl")
    .map((d) => d.name)
    .sort(compareFileNames);
  return names.map((n) => join(dumpDir, n));
}

/** `summaries.jsonl`, если есть. */
export function findSummaries(dumpDir: string): string[] {
  const path = join(dumpDir, "summaries.jsonl");
  return existsSync(path) ? [path] : [];
}

/** Потоковый итератор объектов JSONL (битые строки молча пропускаются). */
export async function* readJsonl(fp: string): AsyncGenerator<{ obj: DumpRow; line: string }> {
  const input = createReadStream(fp, { encoding: "utf8" });
  const rl = createInterface({ input, crlfDelay: Infinity });
  try {
    for await (const raw of rl) {
      const line = raw.trim();
      if (!line) continue;
      try {
        const parsed: unknown = JSON.parse(line);
        const obj = asRecord(parsed);
        if (obj) yield { obj, line };
      } catch {
        // Как iter_jsonl_objects: обрезанную/битую строку пропускаем.
      }
    }
  } finally {
    rl.close();
    input.destroy();
  }
}

/** Прочитать дамп целиком (потоково) и собрать инвентарь. */
export async function scanDump(dumpDir: string): Promise<Inventory> {
  if (!existsSync(dumpDir)) {
    throw new Error(`dump not found: ${dumpDir} (сначала запусти dump-assets)`);
  }

  const chunks = findChunks(dumpDir);
  const summaries = findSummaries(dumpDir);
  const scanner = new DumpScanner();

  for (const fp of chunks) {
    for await (const { obj, line } of readJsonl(fp)) scanner.addChunkRow(obj, line);
  }
  for (const fp of summaries) {
    for await (const { obj } of readJsonl(fp)) {
      const asset = obj.asset;
      scanner.addSummaryRow(obj, typeof asset === "string" ? asset : "summaries");
    }
  }

  const inventory = scanner.finish();
  inventory.stats = { chunkFiles: chunks.length, summaryFiles: summaries.length };
  return inventory;
}
