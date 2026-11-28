/**
 * pot_llm_skip.mts — LLM-классификатор: «переводимый текст» или «мусор».
 *
 * Решение владельца 2026-11-28: POT собирает ВСЁ (структурный отбор), а что
 * реально переводимо — решает переводчик. Этот скрипт готовит для модели
 * вердикты по строкам POT, у которых ещё нет перевода: `TEXT` → остаётся
 * переводимым, `JUNK` → кандидат в подтверждённые skip-id. Модель НЕ правит POT:
 * она предлагает, человек/`config/pot-skip-ids.mts` подтверждает.
 *
 * Важно про речь: междометия, стоны и звукоподражания — это ТЕКСТ
 * (`Ah` → `Ах`), а не мусор. Обратный guard (`normalizeVerdict`) поднимает
 * JUNK→TEXT для явного набора междометий; обратного (TEXT→JUNK) нет.
 *
 * CLI:
 *   node .opencode/skills/extract-text/scripts/pot_llm_skip.mts [--pot <p>]
 *        [--scope untranslated|short] [--ref-po <p> ...] [--url <u>]
 *        [--model <m>] [--batch 20] [--limit N] [--fresh] [--dry-run]
 *
 * Выход:
 *   tmp/llm-skip.jsonl          — кэш {msgid, src, verdict, model} (resume)
 *   tmp/llm-skip-review.md      — сводка + примеры (для ревью человеком)
 *   tmp/llm-skip-ids.json       — готовый кандидат для config/pot-skip-ids.mts
 *   tmp/llm-skip-suspect.jsonl  — JUNK, похожие на настоящие слова (на ревью)
 */
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import process from "node:process";

import { isHashLike, pyStrip } from "./inventory.mts";
import { parsePo } from "./po_file.mts";
import { POT_PATH, writeAtomic } from "./pot_rules.mts";

/** Кандидат: что показываем модели. */
export interface Candidate {
  msgid: string;
  src: string;
  ctxt: string;
  /** Исходная TMP-разметка (`#. rich_text:`), если была. */
  richText?: string;
}

export type Verdict = "TEXT" | "JUNK";
export type Scope = "untranslated" | "short";

/** Ключ записи POT: (msgctxt, msgid) — один msgid может жить в разных ctxt. */
export function entryKey(ctxt: string, msgid: string): string {
  return `${ctxt}\u0000${msgid}`;
}

/**
 * Ключи, переведённые во ВСЕХ переданных po-файлах (языках).
 *
 * «Нет перевода» = хотя бы в одном языке msgstr пуст/записи нет. Так очередь
 * триажа — объединение новых ключей по языкам, а не только ru.
 */
export function translatedKeys(poTexts: readonly string[]): Set<string> {
  if (poTexts.length === 0) return new Set();
  const hits = new Map<string, number>();
  for (const text of poTexts) {
    for (const e of parsePo(text)) {
      if (!e.msgid) continue;
      const key = entryKey(e.msgctxt, e.msgid);
      if (e.msgstr.trim()) hits.set(key, (hits.get(key) ?? 0) + 1);
    }
  }
  return new Set([...hits.entries()].filter(([, n]) => n === poTexts.length).map(([key]) => key));
}

/**
 * Единая точка отбора кандидатов.
 *
 * `untranslated` (по умолчанию) — каждая запись POT без `#, skip`, у которой
 * ещё нет перевода в `translated`: диалоги в бандлах, мысли в скобках,
 * UI-лейблы, короткие токены, идентификаторы, хэши — всё. Порядок POT
 * сохраняется.
 *
 * `short` — старое поведение: только короткие raw-токены без пробелов (≤12).
 */
export function pickCandidates(
  potText: string,
  opts: { scope?: Scope; translated?: ReadonlySet<string> } = {},
): Candidate[] {
  const scope = opts.scope ?? "untranslated";
  const translated = opts.translated ?? new Set<string>();
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const e of parsePo(potText)) {
    if (!e.msgid || e.flags.includes("skip")) continue;
    const src = e.comments.find((c) => c.startsWith("src: "))?.slice(5) ?? "";
    const richText = e.comments.find((c) => c.startsWith("rich_text: "))?.slice(11);
    const text = scope === "short" ? pyStrip(e.msgid) : e.msgid;
    if (scope === "short") {
      if (!src.startsWith("raw:")) continue;
      if (/\s/.test(text) || [...text].length > 12) continue;
    } else if (translated.has(entryKey(e.msgctxt, e.msgid))) {
      continue;
    }
    const identity = scope === "short" ? text : entryKey(e.msgctxt, e.msgid);
    if (seen.has(identity)) continue;
    seen.add(identity);
    out.push({ msgid: text, src, ctxt: e.msgctxt, ...(richText ? { richText } : {}) });
  }
  return out;
}

/**
 * Промпт-система. Междометия/стоны — ТЕКСТ (решение владельца 2026-11-28):
 * `Ah` переводится как `Ах`, значит это работа переводчика, а не skip.
 */
export const SYS = `You decide whether a string from a Unity game build should be translated.
Reply with exactly one line per input: "1. TEXT" or "1. JUNK". Nothing else.

Ask ONE question: can a person read this string and say it in another language?
If yes, answer TEXT.

TEXT — dialogue, narration, thoughts in brackets, moans and interjections
       (Ah -> Ах), UI labels, buttons, tabs, tooltips, item and body-part names.
       A single ordinary word is TEXT: Heels, Chips, Scenes, Chest, Brows,
       Attraction, Close, Dealer, Cutscene, Arm, Log, Chapter, Tools, Clothing,
       Key Items, Pay Half, Access, Accept.
       A word with a number or a separator is TEXT too: Heels_1, Heels-1,
       2-Large, Andro 1 (Arm Back) — the readable word inside is translated,
       the digits and punctuation stay.
JUNK — only values a person cannot read as language: hashes and GUIDs, binary
       garbage, asset paths and file names (Assets/..., *.png, *.bundle),
       dotted namespaces (Asuna.CharManagement.X), CamelCase identifiers
       (SetAnimatorTrigger), save keys, numbers or versions alone.

Never skip a string only because the same word is also used as an asset name
elsewhere in the game: translating it is harmless, a missed label is a bug.`;

/** Однострочное представление msgid (в промпте нет реальных переводов строк). */
function oneLine(s: string): string {
  return s.replace(/\r?\n/g, "\\n");
}

/** Промпт пачки: номер, контекст (ctxt/src/rich), строка. */
export function batchPrompt(items: Candidate[]): string {
  const lines = items.map((c, i) => {
    const parts = [`[ctxt: ${c.ctxt || "ui"}]`, `[src: ${c.src || "unknown"}]`];
    if (c.richText) parts.push(`[rich: ${oneLine(c.richText)}]`);
    return `${i + 1}. ${parts.join(" ")} ${oneLine(c.msgid)}`;
  });
  return `Classify these ${items.length} strings.\n${lines.join("\n")}`;
}

/**
 * Разбор ответа: ровно n вердиктов, иначе null (нужен ретрай).
 *
 * Модель иногда понимает «N.» буквально (проверено 2026-11-23: qwen3.5-9b
 * отвечает `N. JUNK` дословно), поэтому такие строки принимаем ПО ПОРЯДКУ.
 * Числовые номера имеют приоритет: они привязывают вердикт к строке явно.
 */
export function parseVerdicts(text: string, n: number): (Verdict | null)[] | null {
  const out: (Verdict | null)[] = Array.from({ length: n }, () => null);
  let seq = 0;
  for (const line of text.split(/\r?\n/)) {
    const numbered = /^\s*(\d+)\s*[.)]\s*(TEXT|JUNK)\b/i.exec(line);
    if (numbered) {
      const i = Number(numbered[1]) - 1;
      if (i >= 0 && i < n) out[i] = numbered[2].toUpperCase() as Verdict;
      continue;
    }
    const literal = /^\s*N\s*[.)]\s*(TEXT|JUNK)\b/i.exec(line);
    if (literal && seq < n) {
      out[seq] = literal[1].toUpperCase() as Verdict;
      seq += 1;
    }
  }
  return out.every((v) => v !== null) ? out : null;
}

/**
 * Явный набор междометий/стонов, которые ОБЯЗАНЫ быть TEXT.
 *
 * Это не «угадывание по форме» и не фильтр сбора: только страховка после
 * модели (владелец: `Ah` → `Ах`, значит переводимо). Обратного хода
 * (TEXT→JUNK) guard не делает никогда.
 */
const INTERJECTIONS = new Set([
  "ah",
  "ahh",
  "aah",
  "ahhh",
  "oh",
  "ohh",
  "ooh",
  "mmm",
  "mmmm",
  "mmmh",
  "mmh",
  "mhm",
  "mmhm",
  "hmm",
  "hmmm",
  "hhh",
  "ngh",
  "nghh",
  "nghhh",
  "mnh",
  "mnhh",
  "fhh",
  "ffh",
  "fhhh",
  "ghh",
  "ghhh",
  "hah",
  "hahh",
  "heh",
  "haha",
  "eek",
  "ugh",
  "ughh",
  "wah",
  "yess",
  "yes",
  "no",
  "nope",
  "hey",
  "fuck",
  "cum",
  "cummm",
  "god",
  "godh",
  "ghoddhh",
  "mnnhhghh",
  // Короткие вдохи/выдохи, которые не ловятся «двойной буквой».
  "hm",
  "hn",
  "kh",
  "mn",
  "mm",
  "ahn",
  "hmph",
]);

/**
 * Слово-междометие: из явного списка или короткий моан из «речевых» букв
 * (`Hng`, `Mnn`, `Khh`) с гласной. Словарные слова (`song`, `look`) сюда не
 * попадают: их буквы вне набора.
 */
function isInterjectionWord(word: string): boolean {
  // Цифры и внутренние заглавные — признак хэша/идентификатора (`4165f375…`,
  // `ffNA`), а не моана: у междометий внутри только буквы.
  if (/[0-9]/.test(word)) return false;
  if (/[a-z][A-Z]/.test(word)) return false;
  const w = word.replace(/[^\p{L}]/gu, "");
  if (!w) return false;
  const lower = w.toLowerCase();
  if (INTERJECTIONS.has(lower)) return true;
  if ([...w].length < 2 || [...w].length > 10) return false;
  // КАПС-аббревиатуры (`NA`, `VDC`) — не моан.
  if (w === w.toUpperCase() && w.length > 2) return false;
  // Моан почти всегда тянет букву (`Khh`, `Mmm`); слово без повтора вроде
  // `Enum`/`Agf` — это идентификатор, а не голос.
  if (!/(.)\1/u.test(lower)) return false;
  return /^[ahmnoufgyehk]+$/u.test(lower) && /[ahou]/u.test(lower);
}

/** Строка — междометие/моан (возможно, из нескольких таких слов). */
export function isInterjection(msgid: string): boolean {
  const cleaned = msgid.replace(/^[\s([{"'`]+|[\s)\]}"'`,.!?…~-]+$/gu, "").trim();
  if (!cleaned) return false;
  const words = cleaned.split(/\s+/).filter(Boolean);
  return words.length > 0 && words.every(isInterjectionWord);
}

/**
 * Реплика в скобках — мысль персонажа. В игре это проговариваемый текст,
 * поэтому переводится даже одним словом: `(Pay...?)`, `(Resting...?)`.
 *
 * Отличается от технического `(PerversionGaugePanelCanvas)` и путей: у мысли
 * есть пробелы либо обычная пунктуация, а CamelCase-идентификатор без пробелов
 * и с внутренней заглавной — техно.
 */
export function isParenthesizedSpeech(msgid: string): boolean {
  const t = pyStrip(msgid);
  if (!(t.startsWith("(") && t.endsWith(")"))) return false;
  const inner = t.slice(1, -1).trim();
  if (!/[A-Za-z]{2,}/.test(inner)) return false;
  // КАПС в скобках — режиссёрская пометка (`(ZOEY SLAPS HIS FACE HARD)`),
  // она не произносится и не переводится.
  if (!/[a-z]/.test(inner)) return false;
  if (/[/\\]/.test(inner)) return false;
  if (!/\s/.test(inner) && /[a-z][A-Z]/.test(inner)) return false;
  // Одно слово без пунктуации — служебный суффикс (`(Clone)`), а не мысль.
  if (!/\s/.test(inner) && !/[.!?,;:-]/.test(inner)) return false;
  return true;
}

/**
 * Фраза, а не идентификатор: ≥4 слов, минимум два обычных строчных слова и ни
 * одного CamelCase-токена. Так ловятся пропущенные моделью строки новостей и
 * тикеров (`Distribution of the chemical [REDACTED] has increased by 41%.`),
 * но не `HutongGames.PlayMaker.Actions.SetAnimatorTrigger`.
 */
export function isSentenceLike(msgid: string): boolean {
  const t = pyStrip(msgid).replace(/<[^>]*>/g, " ");
  if (/[/\\_=]/.test(t)) return false;
  // Фраза — это несколько слов: без пробела строку режет только hex/идентификатор.
  if (!/\s/.test(t)) return false;
  const words = t.match(/[A-Za-z][A-Za-z'’-]*/g) ?? [];
  if (words.length < 4) return false;
  if (words.some((w) => /[a-z][A-Z]/.test(w))) return false;
  return words.filter((w) => /^[a-z][a-z'’-]+$/.test(w)).length >= 2;
}

const NO_WORD_EXT =
  /\.(png|jpe?g|bundle|unity|asset|prefab|mat|shader|cs|dll|json|wav|mp3|ogg|ttf|otf|txt)$/i;

/**
 * Правило владельца (2026-11-28), одной строкой: «могу прочитать и перевести
 * это на другой язык?» — да, значит переводим.
 *
 * Слово ищется и внутри составных подписей: `Heels_1`, `Heels-1`, `2-Large`,
 * `Andro 1 (Arm Back)` — везде есть читаемое слово, значит это текст.
 * Не текст: хэши/GUID, пути и имена файлов, точечные пространства имён,
 * ключи сохранений, CamelCase-идентификаторы и КАПС-аббревиатуры.
 */
export function hasTranslatableWord(msgid: string): boolean {
  const t = pyStrip(msgid);
  if (!t || !/[A-Za-z]{2,}/.test(t)) return false;
  if (/^[0-9a-f]{8,}$/i.test(t)) return false;
  if (t.includes("/") || t.includes("\\")) return false;
  if (NO_WORD_EXT.test(t)) return false;
  // `Asuna.CharManagement.X` — dots без пробела = пространство имён.
  if (!/\s/.test(t) && t.includes(".")) return false;
  // `134403137483059907_Save` — ключ сохранения.
  if (/^\d+_/.test(t)) return false;
  const segs = t
    .replace(/<[^>]*>/g, " ")
    .split(/[\s_\-.]+/)
    .filter(Boolean);
  return segs.some(
    (w) =>
      /^[A-Za-z]{3,}$/.test(w) &&
      !/^[A-Fa-f]{3,}$/.test(w) && // hex-хвост GUID
      !/^[A-Z]{3,}$/.test(w) && // аббревиатура
      !/[a-z][A-Z]/.test(w), // CamelCase-идентификатор
  );
}

/**
 * Пост-вердиктный guard: JUNK→TEXT для междометий, мыслей в скобках и фраз.
 * TEXT никогда не трогаем — понизить настоящий текст до скипа нельзя.
 */
export function normalizeVerdict(msgid: string, verdict: Verdict): Verdict {
  if (verdict !== "JUNK") return verdict;
  if (
    isInterjection(msgid) ||
    isParenthesizedSpeech(msgid) ||
    isSentenceLike(msgid) ||
    hasTranslatableWord(msgid)
  )
    return "TEXT";
  return verdict;
}

/**
 * «Похоже на настоящие слова» — только для списка на ревью, НЕ для решения.
 *
 * Срабатывает на пробелы или ≥3 строчных букв подряд. JUNK с таким признаком
 * остаётся JUNK (решение модели), но попадает в `*-suspect.jsonl`.
 */
export function looksLikeRealWords(msgid: string): boolean {
  // Хэши/GUID — заведомо JUNK, в список ревью не засоряем (их тысячи).
  if (isHashLike(msgid)) return false;
  return /\s/u.test(msgid) || /[a-z]{3,}/u.test(msgid);
}

async function classify(
  url: string,
  model: string,
  items: Candidate[],
  timeoutMs: number,
): Promise<(Verdict | null)[] | null> {
  const res = await fetch(`${url.replace(/\/+$/, "")}/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: SYS },
        { role: "user", content: `/no_think ${batchPrompt(items)}` },
      ],
      temperature: 0,
      max_tokens: 2048,
      // Без этого модель уходит в размышления и возвращает пустой content
      // (грабли LM Studio, см. AGENTS.md: гасится ТОЛЬКО reasoning_effort).
      reasoning_effort: "none",
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  return parseVerdicts(json.choices?.[0]?.message?.content ?? "", items.length);
}

interface Cli {
  pot: string;
  scope: Scope;
  refPo: string[];
  url: string;
  model: string;
  batch: number;
  limit: number;
  dryRun: boolean;
  fresh: boolean;
  out: string;
}

function parseArgs(argv: string[]): Cli {
  const cli: Cli = {
    pot: POT_PATH,
    scope: "untranslated",
    refPo: [],
    url: "http://127.0.0.1:1234",
    model: "index-translate-9b",
    batch: 20,
    limit: 0,
    dryRun: false,
    fresh: false,
    out: "tmp/llm-skip",
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const val = (): string => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`нет значения для ${a}`);
      return v;
    };
    if (a === "--dry-run") cli.dryRun = true;
    else if (a === "--fresh") cli.fresh = true;
    else if (a === "--pot") cli.pot = val();
    else if (a === "--scope") {
      const scope = val();
      if (scope !== "untranslated" && scope !== "short") {
        throw new Error(`--scope: ожидалось untranslated|short, дано ${scope}`);
      }
      cli.scope = scope;
    } else if (a === "--ref-po") cli.refPo.push(val());
    else if (a === "--url") cli.url = val();
    else if (a === "--model") cli.model = val();
    else if (a === "--batch") cli.batch = Number(val());
    else if (a === "--limit") cli.limit = Number(val());
    else if (a === "--out") cli.out = val();
    else throw new Error(`неизвестный аргумент: ${a}`);
  }
  if (!(cli.batch > 0)) throw new Error("--batch должен быть > 0");
  return cli;
}

/** Пути эталонных po: явные `--ref-po` или все `po/*.po` (кроме шаблона). */
function resolveRefPo(roots: string[], potPath: string): string[] {
  if (roots.length) return roots.map((p) => (isAbsolute(p) ? p : resolve(p)));
  const dir = dirname(potPath);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".po") && f !== "template.pot")
    .sort()
    .map((f) => join(dir, f));
}

/** Кэш вердиктов из jsonl: msgid → verdict (resume по msgid). */
export function readVerdictCache(path: string): Map<string, Verdict> {
  const cache = new Map<string, Verdict>();
  if (!existsSync(path)) return cache;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      const row = JSON.parse(line) as { msgid?: unknown; verdict?: unknown };
      if (typeof row.msgid !== "string") continue;
      if (row.verdict === "TEXT" || row.verdict === "JUNK") cache.set(row.msgid, row.verdict);
    } catch {
      // битая строка кэша — пропускаем, переклассифицируем
    }
  }
  return cache;
}

async function main(argv: string[]): Promise<number> {
  let cli: Cli;
  try {
    cli = parseArgs(argv);
  } catch (err) {
    console.error(`ERROR: ${(err as Error).message}`);
    return 2;
  }
  const refs = resolveRefPo(cli.refPo, cli.pot);
  const translated = translatedKeys(refs.map((p) => readFileSync(p, "utf8")));
  const candidates = pickCandidates(readFileSync(cli.pot, "utf8"), {
    scope: cli.scope,
    translated,
  });
  // Кэш и классификация — по msgid: skip-id в политике тоже по msgid.
  const unique = new Map<string, Candidate>();
  for (const c of candidates) if (!unique.has(c.msgid)) unique.set(c.msgid, c);
  const jsonl = `${cli.out}.jsonl`;
  const cache = cli.dryRun || cli.fresh ? new Map<string, Verdict>() : readVerdictCache(jsonl);
  const pending = [...unique.values()].filter((c) => !cache.has(c.msgid));
  const todo = cli.limit ? pending.slice(0, cli.limit) : pending;

  console.log(
    `scope: ${cli.scope}; po-эталонов: ${refs.length}; записей в очереди: ${candidates.length}; ` +
      `уникальных msgid: ${unique.size}; в кэше: ${cache.size}; к классификации: ${todo.length}; ` +
      `модель: ${cli.model}`,
  );
  if (cli.dryRun) {
    const head = todo.slice(0, cli.batch);
    console.log("\n--- system prompt ---\n");
    console.log(SYS);
    console.log("\n--- user prompt (первая пачка) ---\n");
    console.log(`/no_think ${batchPrompt(head)}`);
    console.log("\n--- формат разбора (синтетический пример, НЕ вердикты модели) ---");
    console.log(
      JSON.stringify({
        answer: "1. TEXT\\n2. JUNK",
        parsed: parseVerdicts("1. TEXT\n2. JUNK", 2),
        cacheLine: { msgid: "<msgid>", src: "<src>", verdict: "TEXT|JUNK", model: cli.model },
      }),
    );
    return 0;
  }

  if (cli.fresh || !existsSync(jsonl)) writeAtomic(jsonl, "");
  const verdicts = new Map<string, Verdict>(cache);
  let failed = 0;

  for (let i = 0; i < todo.length; i += cli.batch) {
    const chunk = todo.slice(i, i + cli.batch);
    let parsed: (Verdict | null)[] | null = null;
    let rest = chunk;
    for (let attempt = 1; attempt <= 3 && !parsed; attempt += 1) {
      try {
        parsed = await classify(cli.url, cli.model, rest, 180_000);
      } catch (err) {
        if (attempt === 3) console.error(`LLM: ${(err as Error).message}`);
      }
      // Не разобрали формат — дробим пачку и пробуем снова (меньше строк —
      // меньше шансов, что модель собьётся).
      if (!parsed && rest.length > 5) rest = rest.slice(0, Math.ceil(rest.length / 2));
    }
    if (!parsed) {
      failed += chunk.length;
      continue;
    }
    chunk.forEach((c, k) => {
      const v = parsed?.[k];
      if (!v) return;
      verdicts.set(c.msgid, v);
      appendFileSync(
        jsonl,
        `${JSON.stringify({ msgid: c.msgid, src: c.src, verdict: v, model: cli.model })}\n`,
        "utf8",
      );
    });
    if ((i / cli.batch) % 5 === 0) {
      console.log(`  ${Math.min(i + cli.batch, todo.length)}/${todo.length}`);
    }
  }

  // Пост-вердиктный guard: междометия никогда не JUNK (JUNK→TEXT).
  const effective = new Map<string, Verdict>();
  for (const [msgid, v] of verdicts) effective.set(msgid, normalizeVerdict(msgid, v));
  const junk = [...effective].filter(([, v]) => v === "JUNK");
  const text = [...effective].filter(([, v]) => v === "TEXT");
  const suspects = junk.filter(([msgid]) => looksLikeRealWords(msgid));
  writeAtomic(
    `${cli.out}-suspect.jsonl`,
    suspects
      .map(
        ([msgid]) =>
          `${JSON.stringify({ msgid, verdict: "JUNK", why: "looks-like-real-words" })}\n`,
      )
      .join(""),
  );
  writeAtomic(
    `${cli.out}-ids.json`,
    `${JSON.stringify({ skip: junk.map(([m]) => m).sort() }, null, 2)}\n`,
  );
  const md = [
    "# LLM-классификация POT (текст vs мусор)",
    "",
    `Модель: \`${cli.model}\`. Scope: \`${cli.scope}\`. Классифицировано: ${effective.size}, ` +
      `TEXT: ${text.length}, JUNK: ${junk.length}, на ревью: ${suspects.length}, сбоев: ${failed}.`,
    "",
    "## Предложено к skip (примеры)",
    "",
    ...junk.slice(0, 40).map(([m]) => `- \`${m}\``),
    "",
    "## Оставлено текстом (примеры)",
    "",
    ...text.slice(0, 40).map(([m]) => `- \`${m}\``),
    "",
    "## JUNK, похожие на настоящие слова (ревью)",
    "",
    ...suspects.slice(0, 40).map(([m]) => `- \`${m}\``),
    "",
    "Полный файл: `tmp/llm-skip.jsonl`, кандидат для политики: `tmp/llm-skip-ids.json`.",
  ].join("\n");
  writeFileSync(`${cli.out}-review.md`, `${md}\n`, "utf8");
  console.log(`готово: ${cli.out}-review.md (JUNK ${junk.length}, TEXT ${text.length})`);
  return 0;
}

if (import.meta.filename === process.argv[1]) {
  process.exitCode = await main(process.argv.slice(2));
}
