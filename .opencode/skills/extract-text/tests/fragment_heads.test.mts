/**
 * fragment_heads.test.mts — страж «потерянной головы реплики» (BUG-0033).
 *
 * Класс дефекта: игра хранит реплику одной строкой, но внутри неё стоит
 * типографский апостроф (`’`, BUG-0033) или многоточие (`…`). Скан раньше рвал
 * строку на не-ASCII байте, голова (`(C`, `I`, `Don`, `Let`) терялась, и в POT
 * попадал обрезанный ключ («mon Zoey…», «m keeping the tip…»). Рантайм ищет
 * полную фразу — реплика оставалась английской.
 *
 * Что проверяет этот тест:
 *   1. детектор `findTruncatedHeads` действительно ловит битые записи
 *      (`broken.jsonl` — уменьшенные копии реальных записей до фикса);
 *   2. на реальных записях ПОСЛЕ фикса (`fixed.jsonl`) битых голов нет, и
 *      полные фразы на месте;
 *   3. легитимные «T'was / D'aww / M-mhm / S-sorry» — НЕ срабатывание
 *      (дефис/апостроф внутри слова, не хвост сокращения);
 *   4. локально (когда есть `tmp/dump`) — прогон по ВСЕМУ реальному дампу:
 *      ни одной обрезанной головы. В CI дампа нет, работает фикстура.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

const REPO = resolve(import.meta.dirname, "../../../..");
const FIXTURES = join(import.meta.dirname, "..", "test_data", "fragment-heads");

/** Одна запись дампа (нужные поля; формат `tmp/dump/*.jsonl`). */
export interface DumpRecord {
  asset?: string;
  path_id?: number | string;
  dialogues?: Array<{ speaker?: string; text?: string; rich_text?: string }>;
}

export interface TruncatedHead {
  asset: string;
  pathId: string;
  text: string;
}

/**
 * Хвост сокращения в НАЧАЛЕ текста: `s `, `t `, `re `, `ve `, `ll `, `d `,
 * `m `, `mon `. Это и есть «потерянная голова»: `Don` + `’` + `t you see…`
 * даёт текст `t you see…`. Короткие реплики (≤12) не считаем — там это может
 * быть осмысленным словом/шумом.
 */
export const TRUNCATED_HEAD = /^(?:s|t|re|ve|ll|d|m|mon)\s/;

/** Пройти записи дампа и вернуть все диалоги с обрезанной головой. */
export function findTruncatedHeads(records: Iterable<DumpRecord>): TruncatedHead[] {
  const hits: TruncatedHead[] = [];
  for (const record of records) {
    for (const dialogue of record.dialogues ?? []) {
      const text = dialogue.text ?? "";
      if (text.length <= 12 || !TRUNCATED_HEAD.test(text)) continue;
      hits.push({
        asset: record.asset ?? "?",
        pathId: String(record.path_id ?? "?"),
        text,
      });
    }
  }
  return hits;
}

/** Разобрать JSONL-файл дампа; битые строки пропускаем (как потребители дампа). */
export function parseDumpJsonl(path: string): DumpRecord[] {
  const records: DumpRecord[] = [];
  for (const line of readFileSync(path, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      records.push(JSON.parse(line) as DumpRecord);
    } catch {
      // не наша запись — потребители дампа тоже пропускают
    }
  }
  return records;
}

const format = (hits: TruncatedHead[]): string =>
  hits.map((h) => `${h.asset}:${h.pathId} ${JSON.stringify(h.text)}`).join("\n  ");

test("детектор ловит обрезанные головы на реальных записях ДО фикса", (t) => {
  const records = parseDumpJsonl(join(FIXTURES, "broken.jsonl"));
  const hits = findTruncatedHeads(records);
  assert.deepEqual(
    hits.map((h) => `${h.asset}:${h.pathId}`).sort(),
    ["sharedassets3:1512", "sharedassets3:1633", "sharedassets4:1178", "sharedassets4:1191"],
    `детектор должен найти все битые записи фикстуры, а нашёл:\n  ${format(hits)}`,
  );
  t.diagnostic(`битых записей в фикстуре: ${hits.length}`);
});

test("на реальных записях ПОСЛЕ фикса голов нет, полные фразы на месте", (t) => {
  const records = parseDumpJsonl(join(FIXTURES, "fixed.jsonl"));
  const hits = findTruncatedHeads(records);
  assert.equal(hits.length, 0, `обрезанные головы вернулись:\n  ${format(hits)}`);

  const texts = records.flatMap((r) => (r.dialogues ?? []).map((d) => d.text ?? ""));
  const expected = [
    "(C'mon Zoey. You don't need a picture of that… )",
    "…I'm keeping the tip, right?",
    "Can't you see I'm getting a… tip?",
    "(Let's see what he's up to.)",
  ];
  for (const phrase of expected) {
    assert.ok(texts.includes(phrase), `в фикстуре нет полной фразы ${JSON.stringify(phrase)}`);
  }
  t.diagnostic(`диалогов в фикстуре: ${texts.length}`);
});

test("легитимные T'was / D'aww / M-mhm / S-sorry не ловятся", () => {
  const legit = [
    "T'was a night of pleasantry and shared romance.",
    "D'aww, you're too kind.",
    "M-mhm... that's it...",
    "S-sorry, I-... I'm busy...",
    "S-sureee..~",
    "D-do you think I could- um... Like... Um.",
    "Khh-..! I-.. I wasn't-..",
  ];
  const records = legit.map((text, i) => ({
    asset: "fixture",
    path_id: i,
    dialogues: [{ text }],
  }));
  const hits = findTruncatedHeads(records);
  assert.equal(hits.length, 0, `ложные срабатывания:\n  ${format(hits)}`);
});

test("реальный дамп: обрезанных голов нет (локальная проверка, в CI skip)", (t) => {
  const dump = join(REPO, "tmp", "dump");
  if (!existsSync(dump)) {
    t.skip("нет tmp/dump — в CI работает фикстура");
    return;
  }
  const files = readdirSync(dump).filter((f) => f.endsWith(".jsonl") && f !== "summaries.jsonl");
  const hits: TruncatedHead[] = [];
  let dialogues = 0;
  for (const file of files) {
    const records = parseDumpJsonl(join(dump, file));
    dialogues += records.reduce((n, r) => n + (r.dialogues?.length ?? 0), 0);
    hits.push(...findTruncatedHeads(records));
  }
  t.diagnostic(`файлов: ${files.length}, диалогов: ${dialogues}`);
  assert.equal(hits.length, 0, `обрезанные головы в дампе:\n  ${format(hits)}`);
});
