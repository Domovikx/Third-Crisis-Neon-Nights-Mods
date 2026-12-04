/**
 * untranslated_audit.mts — НЕБЛОКИРУЮЩИЙ аудит: `msgstr == msgid`.
 *
 * Зачем: гейт полноты (`tests/po_completeness.test.mts`) проверяет только
 * НЕПУСТОТУ перевода. Строка, где msgstr дословно равен msgid, формально
 * переведена — и проходит гейт, хотя игрок видит английский текст. Так жил
 * `GRANTED!` на экране взлома (BUG-0044: «ДОСТУП GRANTED!»).
 *
 * Скрипт НЕ правит данные и всегда завершается кодом 0 на находках — это
 * отчёт для человека перед релизом, а не гейт.
 *
 * Фильтры (по умолчанию):
 *   - только игровой текст: `dialog`, `narration`, `bundle`, `us`, `settings`,
 *     `raw:MonoBehaviour` и доверенные `field:*` (DisplayName, Description,
 *     UnlockHint, ItemName, m_text, TakenFromInventoryText);
 *   - `#, skip` не считается (строка не попадает в `.dat`);
 *   - минимум 2 слова (`--min-words 1` покажет и однокнопочные подписи вроде
 *     `GRANTED!`);
 *   - технические ID/ассеты/шрифты/PlayMaker-метки скрыты
 *     (`--include-technical` покажет);
 *   - бренды, имена и чистые междометия/стоны скрыты (`--include-allowed`
 *     покажет).
 *
 *   node .opencode/skills/extract-text/scripts/untranslated_audit.mts
 *   node .opencode/skills/extract-text/scripts/untranslated_audit.mts --json
 *   node .opencode/skills/extract-text/scripts/untranslated_audit.mts --min-words 1
 *   node .opencode/skills/extract-text/scripts/untranslated_audit.mts --langs de,ru
 *   node .opencode/skills/extract-text/scripts/untranslated_audit.mts --out tmp/untranslated.md
 *
 * Повод: BUG-0044 (`bugs/BUG-0044-hacking-granted-untranslated.md`).
 */
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";

import { LANGUAGE_PRIORITY } from "../../../../config/language-priority.mts";
import { parsePo, type PoEntry } from "./po_file.mts";

/** Языки перевода в порядке приоритета (`en` — источник, не файл). */
export const AUDIT_LANGS: readonly string[] = LANGUAGE_PRIORITY.languages
  .map((l) => l.code)
  .filter((code) => code !== "en");

/** Источники, которые видит игрок (остальные — провенанс ассетов). */
const GAME_SOURCES = new Set([
  "dialog",
  "narration",
  "bundle",
  "us",
  "settings",
  "raw:MonoBehaviour",
  "field:DisplayName",
  "field:Description",
  "field:UnlockHint",
  "field:ItemName",
  "field:m_text",
  "field:TakenFromInventoryText",
]);

/** Служебные подписи, которые не переводятся (ассеты/шрифты/API/FSM). */
const ACTION_RX =
  /^(?:Set|Setup|Move|Show|Add|Remove|Enable|Disable|Toggle|Play|Stop|Wait|Get|Find|Update|Create|Destroy|Open|Close|Spawn|Clear|Send|Call|Start|Finish|Load|Save|Use|Track|Unlock|Increase|Decrease|Reset|Apply|Select|Choose|Random|Next|Loop)\b/;

const PRESET_RX = /\b(?:Presets?|Intro|Dialogue\s+\d+|dialogue\s+\d+|FSM|Inspection|Animation)\b/;
const FONT_RX =
  /\b(?:SDF|SDFFg|Fonts? & Materials)\b|\b(?:Liberation|Noto|Orbitron|PressStart2P|ZenDots|HVD|HoneyScript)\b|-(?:Bold|SemiBold|Regular|Medium|Black|ExtraBold)\b/;
const PLATFORM_RX =
  /\b(?:AMD|APU|Lowpassed|ClearQueueSources|SpriteGroupFade|MonoBehaviour|PlayMakerFSM|Playmaker)\b|^yyyy-MM-dd|Lorem ipsum|\b(?:Alpha|Beta):\s*(?:N\/A|\d)/;
const API_RX = /(?:^|[\s.])(?:UnityEngine|System|HutongGames|PlayMaker|ANToolkit|Asuna)\.[A-Za-z]/;
const ASSEMBLY_RX = /,\s*(?:Version|Culture|PublicKeyToken)=/;
const GUID_RX = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const HASH_RX = /^[0-9a-f]{12,}$/i;
const EXT_RX =
  /\.(?:png|jpe?g|bundle|unity|asset|prefab|mat|shader|cs|dll|json|wav|mp3|ogg|ttf|otf|txt)\b/i;
const PATH_RX = /(?<!\/)\/(?!\/)|\\/;
const CAMEL_RX = /(?:^|\s)[a-z]+[A-Z][A-Za-z]*/;

/**
 * Бренды и имена, которым положено совпадать с оригиналом. Список узкий:
 * сюда попадает только то, что уже проверено глазами; расширять по одному.
 */
const ALLOWLIST: readonly { rx: RegExp; reason: string }[] = [
  { rx: /^Anduo Games$/i, reason: "бренд" },
  { rx: /LoveSense Omnibuzz/i, reason: "бренд" },
  { rx: /^Lovense(?:\b|:)/i, reason: "бренд" },
  {
    rx: /^SLUT \(Sexual Logistics and Utility Transport\) Service$/i,
    reason: "аббревиатура-бренд",
  },
  { rx: /^INSANITORIUM STUDIOS!?$/i, reason: "бренд" },
  { rx: /^Synforma Corp\.?$/i, reason: "бренд" },
  { rx: /^Neon Lime\.?$/i, reason: "название напитка" },
  { rx: /^(?:Mira Bitner|Rugnar Cole|Varen Koss|Trov Hask)$/i, reason: "имя персонажа" },
  { rx: /^Femboy Uwawa$/i, reason: "имя/возглас" },
];

/**
 * Чистые междометия и стоны: строка из одних таких токенов — не речь для
 * перевода (`Mmm... Hhh...`, `Ahh~ Mmmh~!`). Это именно allowlist слов, а не
 * эвристика «нет английского слова»: реальную короткую реплику (`Got it.`)
 * список не прячет.
 */
const INTERJECTIONS = new Set([
  "ah",
  "aah",
  "aahh",
  "ahh",
  "ahhh",
  "ahhhh",
  "oh",
  "ooh",
  "oohh",
  "ohh",
  "uh",
  "uhh",
  "eh",
  "ehh",
  "mm",
  "mmm",
  "mmmm",
  "mmh",
  "mmmh",
  "mmmhh",
  "mmmhhh",
  "mh",
  "mhm",
  "mhmm",
  "mhmmm",
  "hm",
  "hmm",
  "hmmm",
  "hphm",
  "hhh",
  "hhhh",
  "heh",
  "hehe",
  "hehehe",
  "hah",
  "haha",
  "hahh",
  "ha",
  "ugh",
  "uff",
  "hng",
  "hmpf",
  "hmph",
  "mph",
  "mffh",
  "mfffh",
  "mmf",
  "ngh",
  "nghh",
  "nhh",
  "mnh",
  "mnhh",
  "fhh",
  "fhhh",
  "khh",
  "khhh",
  "ghh",
  "ghhh",
  "phh",
  "phhh",
  "pfh",
  "pff",
  "pfft",
  "tch",
  "tsk",
  "huh",
  "hrm",
  "mraow",
  "nya",
  "uwawa",
]);

/**
 * Опора «это английская фраза»: местоимение, служебное слово, частый глагол
 * или UI-подпись. Если в многословной строке НЕТ ни одного такого слова, это
 * почти всегда стон/кредит художника/имя ассета (`Fghhaaahhh... Mnhhh...`,
 * `Aaron Krogh`, `Apex Wet`), а не непереведённая речь.
 *
 * Список намеренно широкий: ложное «это фраза» лишь добавит строку в отчёт,
 * а ложное «это стон» спрячет реальный дефект — поэтому лучше перебор.
 */
const COMMON_EN = new Set([
  "about",
  "above",
  "accept",
  "access",
  "achieve",
  "across",
  "add",
  "after",
  "again",
  "against",
  "agree",
  "all",
  "allow",
  "almost",
  "already",
  "also",
  "always",
  "am",
  "among",
  "an",
  "and",
  "another",
  "answer",
  "any",
  "anyone",
  "anything",
  "are",
  "aren't",
  "around",
  "as",
  "ask",
  "at",
  "available",
  "back",
  "bad",
  "be",
  "beautiful",
  "because",
  "become",
  "been",
  "before",
  "begin",
  "behind",
  "being",
  "believe",
  "below",
  "best",
  "better",
  "between",
  "big",
  "body",
  "book",
  "boss",
  "both",
  "boy",
  "bring",
  "brother",
  "but",
  "buy",
  "by",
  "call",
  "came",
  "can",
  "can't",
  "cancel",
  "car",
  "care",
  "change",
  "chapter",
  "check",
  "child",
  "choose",
  "city",
  "close",
  "clothes",
  "cold",
  "come",
  "complete",
  "completed",
  "confirm",
  "continue",
  "could",
  "crazy",
  "cute",
  "dad",
  "day",
  "dead",
  "decide",
  "decline",
  "describe",
  "description",
  "did",
  "didn't",
  "die",
  "difficult",
  "do",
  "does",
  "doesn't",
  "doing",
  "done",
  "don't",
  "door",
  "down",
  "drink",
  "drop",
  "during",
  "each",
  "easy",
  "eat",
  "either",
  "else",
  "end",
  "enough",
  "enter",
  "equip",
  "equipment",
  "error",
  "even",
  "ever",
  "every",
  "everyone",
  "everything",
  "exit",
  "expect",
  "experience",
  "face",
  "failed",
  "false",
  "far",
  "fast",
  "father",
  "feel",
  "few",
  "fight",
  "find",
  "fine",
  "finish",
  "first",
  "food",
  "for",
  "forget",
  "found",
  "free",
  "friend",
  "from",
  "fuck",
  "game",
  "gave",
  "get",
  "girl",
  "give",
  "go",
  "going",
  "gone",
  "good",
  "got",
  "granted",
  "great",
  "guy",
  "hair",
  "half",
  "hand",
  "hands",
  "happen",
  "happy",
  "hard",
  "has",
  "hasn't",
  "hate",
  "have",
  "haven't",
  "he",
  "head",
  "hear",
  "heart",
  "hello",
  "help",
  "her",
  "here",
  "hers",
  "herself",
  "hey",
  "hi",
  "high",
  "him",
  "himself",
  "his",
  "hold",
  "home",
  "hope",
  "hot",
  "house",
  "how",
  "however",
  "huh",
  "husband",
  "if",
  "in",
  "inventory",
  "into",
  "is",
  "isn't",
  "it",
  "it's",
  "its",
  "itself",
  "journal",
  "just",
  "keep",
  "kid",
  "kill",
  "kind",
  "know",
  "language",
  "last",
  "late",
  "leave",
  "left",
  "less",
  "let",
  "let's",
  "level",
  "life",
  "like",
  "listen",
  "little",
  "live",
  "load",
  "loading",
  "locked",
  "log",
  "long",
  "look",
  "love",
  "low",
  "made",
  "make",
  "man",
  "many",
  "map",
  "may",
  "maybe",
  "me",
  "mean",
  "might",
  "mind",
  "mine",
  "mom",
  "money",
  "more",
  "morning",
  "most",
  "mother",
  "move",
  "much",
  "must",
  "my",
  "myself",
  "name",
  "need",
  "never",
  "new",
  "next",
  "nice",
  "night",
  "no",
  "none",
  "not",
  "nothing",
  "now",
  "of",
  "off",
  "often",
  "ok",
  "okay",
  "old",
  "on",
  "once",
  "one",
  "only",
  "open",
  "option",
  "options",
  "or",
  "other",
  "our",
  "ours",
  "out",
  "over",
  "own",
  "panic",
  "people",
  "perhaps",
  "person",
  "place",
  "play",
  "please",
  "pretty",
  "put",
  "quest",
  "quests",
  "quit",
  "quite",
  "ran",
  "ready",
  "real",
  "really",
  "remember",
  "resume",
  "retry",
  "right",
  "room",
  "run",
  "sad",
  "safe",
  "said",
  "same",
  "save",
  "saw",
  "say",
  "scared",
  "scene",
  "scenes",
  "see",
  "seem",
  "sell",
  "serious",
  "set",
  "settings",
  "she",
  "should",
  "show",
  "shut",
  "sick",
  "sister",
  "sit",
  "sleep",
  "small",
  "so",
  "some",
  "someone",
  "something",
  "son",
  "soon",
  "sorry",
  "speak",
  "stand",
  "start",
  "stay",
  "still",
  "stop",
  "strange",
  "such",
  "sure",
  "take",
  "talk",
  "tell",
  "than",
  "thank",
  "thanks",
  "that",
  "the",
  "their",
  "theirs",
  "them",
  "themselves",
  "then",
  "there",
  "these",
  "they",
  "thing",
  "think",
  "this",
  "those",
  "though",
  "thought",
  "through",
  "time",
  "tired",
  "to",
  "today",
  "tomorrow",
  "too",
  "took",
  "total",
  "true",
  "try",
  "turn",
  "under",
  "understand",
  "until",
  "up",
  "us",
  "use",
  "very",
  "wait",
  "walk",
  "want",
  "was",
  "wasn't",
  "water",
  "way",
  "we",
  "well",
  "went",
  "were",
  "weren't",
  "what",
  "when",
  "where",
  "which",
  "while",
  "who",
  "why",
  "wife",
  "will",
  "wish",
  "with",
  "without",
  "woman",
  "women",
  "won't",
  "word",
  "work",
  "world",
  "would",
  "wrong",
  "yeah",
  "yes",
  "yet",
  "you",
  "young",
  "your",
  "yours",
  "yourself",
]);

/** Есть ли в строке опора обычной английской фразы (см. COMMON_EN). */
export function hasEnglishAnchor(msgid: string): boolean {
  const words = msgid.toLowerCase().match(/[a-z][a-z'’]*/g) ?? [];
  return words.some((w) => COMMON_EN.has(w));
}

const srcOf = (e: PoEntry): string => e.comments.find((c) => c.startsWith("src: "))?.slice(5) ?? "";

/** Слова с буквами (пунктуация и пробелы не считаются). */
export function countWords(text: string): number {
  return (text.match(/\p{L}[\p{L}\p{N}'’_-]*/gu) ?? []).length;
}

/** Чистые междометия/стоны? (`Mmm... Hhh...`) */
export function isInterjectionOnly(msgid: string): boolean {
  const words = msgid.toLowerCase().match(/[a-z]+/g) ?? [];
  return words.length > 0 && words.every((w) => INTERJECTIONS.has(w));
}

/** Причина «техническая подпись» (null — текст для игрока). */
export function technicalReason(msgid: string, src: string, msgctxt: string): string | null {
  if (msgctxt === "speaker:FINISHED") return "метка PlayMaker (FINISHED)";
  if (API_RX.test(msgid)) return "API/пространство имён";
  if (ASSEMBLY_RX.test(msgid)) return "сборка .NET";
  if (GUID_RX.test(msgid) || HASH_RX.test(msgid)) return "GUID/хэш";
  if (EXT_RX.test(msgid)) return "имя файла";
  if (PATH_RX.test(msgid)) return "путь к ассету";
  if (/@[A-Za-z0-9_]/.test(msgid)) return "кредит художника/@handle";
  if (/^Pinup[_ ]\d/i.test(msgid)) return "ассет пин-апа";
  if (!/\s/.test(msgid) && /[._]/.test(msgid)) return "идентификатор";
  if (/^\d+(?:\.\d+)?\s*-\s*/.test(msgid)) return "FSM-состояние";
  if (FONT_RX.test(msgid)) return "шрифт";
  if (PLATFORM_RX.test(msgid)) return "техническая подпись";
  if (CAMEL_RX.test(msgid)) return "CamelCase-идентификатор";
  // Подписи объектов/FSM в raw-куче почти всегда без конца предложения;
  // игровой текст оттуда уже размечен как `src: dialog`, а UI — как `us`.
  // Однокнопочные подписи (`ACCESS`) не прячем: это как раз класс BUG-0044.
  if (src === "raw:MonoBehaviour" && countWords(msgid) >= 2 && !/[.!?…]/.test(msgid))
    return "подпись объекта/FSM";
  if (src === "bundle" && countWords(msgid) >= 2 && !/[.!?…]/.test(msgid))
    return "имя пресета/сцены";
  // Метки PlayMaker/FSM: повелительный глагол без конца предложения.
  if (src !== "dialog" && !/[.!?…]/.test(msgid) && ACTION_RX.test(msgid))
    return "метка PlayMaker/FSM";
  // Имена пресетов/сцен (`Nova Intro`, `Cypher Presets`, `Dialogue 1`).
  if (src !== "dialog" && !/[.!?…]/.test(msgid) && PRESET_RX.test(msgid))
    return "имя пресета/сцены";
  return null;
}

/** Причина «допустимо оставить как есть» (null — кандидат на перевод). */
export function allowedReason(msgid: string): string | null {
  for (const { rx, reason } of ALLOWLIST) if (rx.test(msgid)) return reason;
  if (isInterjectionOnly(msgid)) return "междометие/стон";
  if (!hasEnglishAnchor(msgid)) return "нет обычных английских слов (возглас/имя)";
  return null;
}

export interface UntranslatedHit {
  lang: string;
  msgctxt: string;
  src: string;
  msgid: string;
  msgstr: string;
  words: number;
  /** Причина «техническая подпись» (null — не техническая). */
  technical: string | null;
  /** Причина «допустимо» (null — не в allowlist). */
  allowed: string | null;
}

export interface SkippedCounts {
  empty: number;
  skipFlag: number;
  nonGameText: number;
  tooShort: number;
  technical: number;
  allowed: number;
}

export interface LangAudit {
  lang: string;
  /** Всего записей языка. */
  total: number;
  /** Записей с msgstr == msgid (без учёта фильтров). */
  identity: number;
  /** Кандидатов после фильтров. */
  hits: number;
}

export interface UntranslatedAudit {
  langs: string[];
  minWords: number;
  checked: number;
  identity: number;
  skipped: SkippedCounts;
  byLang: LangAudit[];
  /** Кандидаты после фильтров (технические/allowlist — по флагам). */
  hits: UntranslatedHit[];
}

export interface AuditOptions {
  minWords?: number;
  includeTechnical?: boolean;
  includeAllowed?: boolean;
  /** Показать все источники, а не только игровой текст. */
  allSources?: boolean;
}

/** Собрать кандидатов по одному PO-файлу. */
export function auditEntries(
  entries: PoEntry[],
  lang: string,
  opts: AuditOptions = {},
): { total: number; identity: number; hits: UntranslatedHit[]; skipped: SkippedCounts } {
  const minWords = opts.minWords ?? 2;
  const includeTechnical = opts.includeTechnical ?? false;
  const includeAllowed = opts.includeAllowed ?? false;
  const allSources = opts.allSources ?? false;
  const skipped: SkippedCounts = {
    empty: 0,
    skipFlag: 0,
    nonGameText: 0,
    tooShort: 0,
    technical: 0,
    allowed: 0,
  };
  const hits: UntranslatedHit[] = [];
  let identity = 0;

  for (const e of entries) {
    if (!e.msgid) continue;
    if (e.flags.includes("skip")) {
      if (e.msgstr && e.msgstr === e.msgid) skipped.skipFlag += 1;
      continue;
    }
    if (!e.msgstr) {
      skipped.empty += 1;
      continue;
    }
    if (e.msgstr !== e.msgid) continue;
    identity += 1;

    const src = srcOf(e);
    if (!allSources && !GAME_SOURCES.has(src)) {
      skipped.nonGameText += 1;
      continue;
    }
    const words = countWords(e.msgid);
    if (words < minWords) {
      skipped.tooShort += 1;
      continue;
    }
    const technical = technicalReason(e.msgid, src, e.msgctxt);
    if (technical && !includeTechnical) {
      skipped.technical += 1;
      continue;
    }
    const allowed = allowedReason(e.msgid);
    if (allowed && !includeAllowed) {
      skipped.allowed += 1;
      continue;
    }
    hits.push({
      lang,
      msgctxt: e.msgctxt,
      src,
      msgid: e.msgid,
      msgstr: e.msgstr,
      words,
      technical,
      allowed,
    });
  }
  return { total: entries.length, identity, hits, skipped };
}

/** Прогон по всем языкам аудита (файлы `po/<lang>.po`). */
export function auditPoDir(
  poDir: string,
  langs: readonly string[] = AUDIT_LANGS,
  opts: AuditOptions = {},
): UntranslatedAudit {
  const report: UntranslatedAudit = {
    langs: [...langs],
    minWords: opts.minWords ?? 2,
    checked: 0,
    identity: 0,
    skipped: { empty: 0, skipFlag: 0, nonGameText: 0, tooShort: 0, technical: 0, allowed: 0 },
    byLang: [],
    hits: [],
  };
  for (const lang of langs) {
    const entries = parsePo(readFileSync(resolve(poDir, `${lang}.po`), "utf8"));
    const parsed = auditEntries(entries, lang, opts);
    report.checked += parsed.total;
    report.identity += parsed.identity;
    for (const key of Object.keys(report.skipped) as (keyof SkippedCounts)[])
      report.skipped[key] += parsed.skipped[key];
    report.byLang.push({
      lang,
      total: parsed.total,
      identity: parsed.identity,
      hits: parsed.hits.length,
    });
    report.hits.push(...parsed.hits);
  }
  return report;
}

/** Текстовый отчёт (детерминированный: язык → порядок файла). */
export function renderAudit(report: UntranslatedAudit): string {
  const lines = [
    "# Аудит: msgstr совпадает с msgid",
    "",
    `Языки: ${report.langs.join(", ")}; проверено записей: ${report.checked}.`,
    `msgstr == msgid: ${report.identity}; кандидатов после фильтров: ${report.hits.length}` +
      ` (min words: ${report.minWords}).`,
    "",
    "Пропущено: " +
      [
        `пустой msgstr: ${report.skipped.empty}`,
        `#, skip: ${report.skipped.skipFlag}`,
        `не игровой текст: ${report.skipped.nonGameText}`,
        `короче ${report.minWords} слов: ${report.skipped.tooShort}`,
        `технические: ${report.skipped.technical}`,
        `allowlist: ${report.skipped.allowed}`,
      ].join(", ") +
      ".",
    "",
  ];

  for (const lang of report.byLang) {
    const list = report.hits.filter((h) => h.lang === lang.lang);
    lines.push(`## ${lang.lang} — ${list.length} (всего msgstr == msgid: ${lang.identity})`);
    if (!list.length) {
      lines.push("Кандидатов нет.", "");
      continue;
    }
    for (const h of list) {
      const where = [h.msgctxt, h.src].filter(Boolean).join(", ");
      lines.push(`- [${where}] ${JSON.stringify(h.msgid)}`);
      lines.push(`  → ${JSON.stringify(h.msgstr)}`);
      const notes: string[] = [];
      if (h.technical) notes.push(`техническое: ${h.technical}`);
      if (h.allowed) notes.push(`allowlist: ${h.allowed}`);
      if (notes.length) lines.push(`  ${notes.join("; ")}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

const USAGE = `Usage: node untranslated_audit.mts [--po-dir <dir>] [--langs <csv>]
       [--min-words <n>] [--include-technical] [--include-allowed]
       [--all-sources] [--json] [--out <path>]

  --po-dir <dir>        каталог с po (по умолчанию po)
  --langs <csv>         языки (по умолчанию все 10 из config/language-priority)
  --min-words <n>       минимум слов в msgid (по умолчанию 2; 1 — однокнопочные
                        подписи вроде GRANTED!)
  --include-technical   показать технические подписи (шрифты/FSM/ассеты)
  --include-allowed     показать бренды/имена/междометия из allowlist
  --all-sources         не фильтровать провенанс (все записи PO)
  --json                вывести UntranslatedAudit как JSON
  --out <path>          записать отчёт в файл (атомарно; по умолчанию stdout)`;

interface Cli {
  poDir: string;
  langs: string[];
  minWords: number;
  includeTechnical: boolean;
  includeAllowed: boolean;
  allSources: boolean;
  json: boolean;
  out: string | null;
}

function parseLangs(csv: string): string[] {
  const out: string[] = [];
  for (const raw of csv
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)) {
    if (!AUDIT_LANGS.includes(raw))
      throw new Error(`язык «${raw}» не входит в аудит (${AUDIT_LANGS.join(", ")})`);
    out.push(raw);
  }
  if (!out.length) throw new Error("--langs пуст");
  return out;
}

function parseArgs(argv: string[]): Cli {
  const cli: Cli = {
    poDir: "po",
    langs: [...AUDIT_LANGS],
    minWords: 2,
    includeTechnical: false,
    includeAllowed: false,
    allSources: false,
    json: false,
    out: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--json") cli.json = true;
    else if (arg === "--include-technical") cli.includeTechnical = true;
    else if (arg === "--include-allowed") cli.includeAllowed = true;
    else if (arg === "--all-sources") cli.allSources = true;
    else if (arg === "--po-dir" || arg === "--langs" || arg === "--min-words" || arg === "--out") {
      const value = argv[++i];
      if (value === undefined) throw new Error(`нет значения для ${arg}`);
      if (arg === "--po-dir") cli.poDir = resolve(value);
      else if (arg === "--out") cli.out = resolve(value);
      else if (arg === "--langs") cli.langs = parseLangs(value);
      else {
        const n = Number(value);
        if (!Number.isInteger(n) || n < 1)
          throw new Error(`--min-words: ожидалось целое ≥ 1, дано «${value}»`);
        cli.minWords = n;
      }
    } else if (arg.startsWith("--po-dir=")) cli.poDir = resolve(arg.slice(9));
    else if (arg.startsWith("--langs=")) cli.langs = parseLangs(arg.slice(8));
    else if (arg.startsWith("--min-words=")) {
      const value = arg.slice(12);
      const n = Number(value);
      if (!Number.isInteger(n) || n < 1)
        throw new Error(`--min-words: ожидалось целое ≥ 1, дано «${value}»`);
      cli.minWords = n;
    } else if (arg.startsWith("--out=")) cli.out = resolve(arg.slice(6));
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
    return 2;
  }
  const report = auditPoDir(cli.poDir, cli.langs, {
    minWords: cli.minWords,
    includeTechnical: cli.includeTechnical,
    includeAllowed: cli.includeAllowed,
    allSources: cli.allSources,
  });
  if (cli.json) {
    console.log(JSON.stringify(report, null, 2));
    return 0;
  }
  const text = renderAudit(report);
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
