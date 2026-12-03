/**
 * po_completeness.test.mts — гейт полноты PO по ВСЕМ не-skip строкам POT.
 *
 * BUG-0033 показал класс дефекта: ключ в POT есть, а перевода нет (или он
 * привязан к обрезанному ключу) — в игре английская реплика. POT-инварианты
 * проверяют структуру, но НЕ полноту переводов по языкам. Этот тест её
 * закрывает:
 *
 *   - КАЖДАЯ запись POT без `#, skip` (dialog, narration, ui, raw) обязана
 *     иметь непустой `msgstr` в каждом из 10 языков. Раньше гейт смотрел только
 *     dialog — из-за этого пять UI-задач `(Optional)` (BUG-0039) жили без
 *     перевода и никто не падал;
 *   - два ключа BUG-0033 закреплены явно: они должны быть в POT и переведены
 *     везде (регресс на «перевод остался на обрезанном ключе»).
 *
 * Почему по POT, а не по дампу: `po/*.po` собирается из POT, поэтому
 * единственный источник правды для «что должно быть переведено» — POT.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { LANGUAGE_PRIORITY } from "../../../../config/language-priority.mts";
import { parsePo, type PoEntry } from "../scripts/po_file.mts";

const REPO = resolve(import.meta.dirname, "../../../..");
const POT = join(REPO, "po", "template.pot");

/** Языки перевода в порядке приоритета (en — источник, не файл перевода). */
export const LANGS = LANGUAGE_PRIORITY.languages.map((l) => l.code).filter((code) => code !== "en");

const srcOf = (entry: PoEntry): string =>
  entry.comments.find((c) => c.startsWith("src: "))?.slice(5) ?? "";

/** Что игрок реально видит: диалог, наррация и UI-строки. */
const isGameText = (entry: PoEntry): boolean =>
  ["dialog", "narration", "ui", "raw:MonoBehaviour"].some((src) => srcOf(entry) === src);

/** Ключи из BUG-0039: задачи с маркером (Optional) уходили в skip. */
const BUG0039_KEYS = [
  "(Optional) Ask a friend for a picture of their boobs.",
  "(Optional) Show the dealer your boobs.",
  "(Optional) Take a picture of the andro woman's boobs.",
  "(Optional) Use a Slutbox to distract the Enforcers",
  "(Optional) Wait for the Enforcers to leave",
];

/** Ключи из BUG-0033: голова реплики терялась на типографском знаке. */
const BUG0033_KEYS = [
  "(C'mon Zoey. You don't need a picture of that… )",
  "…I'm keeping the tip, right?",
];

/** Ключи из BUG-0040: короткие междометия были скипом `reviewed`. */
const BUG0040_KEYS = [
  "AGHH!",
  "Ghh-!",
  "Heh-",
  "Hmm~?",
  "Hmpf.",
  "Hng-!!",
  "Hot.",
  "Hrm.",
  "Kch...",
  "Khchh...",
  "Mffh!",
  "Mmfhh!",
  "Mmmhm~",
  "Mmmh~",
  "Mmmh~!",
  "Mmmmhm~",
  "RAAA-",
  "Sur-",
  "There.",
  "W-",
];

test("каждая не-skip строка POT (dialog/ui/raw) переведена во всех 10 языках", (t) => {
  if (!existsSync(POT)) {
    t.skip("нет po/template.pot");
    return;
  }
  const pot = parsePo(readFileSync(POT, "utf8")).filter((e) => e.msgid);
  const required = pot.filter((e) => !e.flags.includes("skip"));
  assert.ok(required.length > 15000, `подозрительно мало переводимых записей: ${required.length}`);

  const problems: string[] = [];
  for (const lang of LANGS) {
    const path = join(REPO, "po", `${lang}.po`);
    assert.ok(existsSync(path), `нет po/${lang}.po`);
    const po = new Map(
      parsePo(readFileSync(path, "utf8")).map((e) => [`${e.msgctxt}\u0000${e.msgid}`, e]),
    );
    let empty = 0;
    for (const entry of required) {
      const translated = po.get(`${entry.msgctxt}\u0000${entry.msgid}`);
      if (!translated || !translated.msgstr) {
        empty += 1;
        if (problems.length < 40) {
          problems.push(`${lang}: ${entry.msgctxt} ${JSON.stringify(entry.msgid.slice(0, 90))}`);
        }
      }
    }
    t.diagnostic(`${lang}: переводимых записей ${required.length}, без перевода ${empty}`);
    assert.equal(empty, 0, `непереведённые dialog-строки (${empty}):\n  ${problems.join("\n  ")}`);
  }
});

test("ключи BUG-0039 (Optional-задачи) в POT и переведены во всех 10 языках", (t) => {
  if (!existsSync(POT)) {
    t.skip("нет po/template.pot");
    return;
  }
  const pot = new Set(parsePo(readFileSync(POT, "utf8")).map((e) => e.msgid));
  for (const key of BUG0039_KEYS) assert.ok(pot.has(key), `нет в POT: ${key}`);
  for (const lang of LANGS) {
    const po = new Map(
      parsePo(readFileSync(join(REPO, "po", `${lang}.po`), "utf8")).map((e) => [e.msgid, e.msgstr]),
    );
    for (const key of BUG0039_KEYS) {
      const tr = po.get(key);
      assert.ok(tr && tr.trim(), `${lang}: пустой перевод для ${key}`);
    }
  }
});

test("ключи BUG-0033 есть в POT и переведены во всех 10 языках", (t) => {
  if (!existsSync(POT)) {
    t.skip("нет po/template.pot");
    return;
  }
  const pot = new Set(parsePo(readFileSync(POT, "utf8")).map((e) => e.msgid));
  for (const key of BUG0033_KEYS) {
    assert.ok(pot.has(key), `в POT нет полного ключа ${JSON.stringify(key)}`);
  }
  for (const lang of LANGS) {
    const po = parsePo(readFileSync(join(REPO, "po", `${lang}.po`), "utf8"));
    for (const key of BUG0033_KEYS) {
      const entry = po.find((e) => e.msgid === key);
      assert.ok(entry, `${lang}: нет записи для ${JSON.stringify(key)}`);
      assert.ok(entry.msgstr, `${lang}: пустой перевод для ${JSON.stringify(key)}`);
    }
  }
  t.diagnostic(`языков: ${LANGS.length}, ключей: ${BUG0033_KEYS.length}`);
});

test("ключи BUG-0040 (междометия) в POT без skip и переведены во всех языках", (t) => {
  if (!existsSync(POT)) {
    t.skip("нет po/template.pot");
    return;
  }
  const pot = parsePo(readFileSync(POT, "utf8"));
  for (const key of BUG0040_KEYS) {
    const entries = pot.filter((e) => e.msgid === key);
    assert.ok(entries.length > 0, `в POT нет междометия ${JSON.stringify(key)}`);
    assert.ok(
      entries.every((e) => !e.flags.includes("skip")),
      `${JSON.stringify(key)} снова в skip: междометие — полноценная реплика`,
    );
  }
  for (const lang of LANGS) {
    const po = parsePo(readFileSync(join(REPO, "po", `${lang}.po`), "utf8"));
    for (const key of BUG0040_KEYS) {
      const entry = po.find((e) => e.msgid === key && e.msgstr);
      assert.ok(entry?.msgstr, `${lang}: пустой перевод для ${JSON.stringify(key)}`);
    }
  }
  t.diagnostic(`языков: ${LANGS.length}, междометий: ${BUG0040_KEYS.length}`);
});
