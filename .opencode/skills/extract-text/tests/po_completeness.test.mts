/**
 * po_completeness.test.mts — гейт полноты PO по диалоговым строкам.
 *
 * BUG-0033 показал класс дефекта: ключ в POT есть, а перевода нет (или он
 * привязан к обрезанному ключу) — в игре английская реплика. POT-инварианты
 * проверяют структуру, но НЕ полноту переводов по языкам. Этот тест её
 * закрывает:
 *
 *   - каждая запись POT с `#. src: dialog` (и `narration`, если появится),
 *     которая не помечена `#, skip`, обязана иметь непустой `msgstr`
 *     в КАЖДОМ из 10 языков (`config/language-priority.mts`, кроме en);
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

const isGameText = (entry: PoEntry): boolean =>
  ["dialog", "narration"].some((src) => srcOf(entry) === src);

/** Ключи из BUG-0033: голова реплики терялась на типографском знаке. */
const BUG0033_KEYS = [
  "(C'mon Zoey. You don't need a picture of that… )",
  "…I'm keeping the tip, right?",
];

test("каждая dialog/narration-строка POT переведена во всех 10 языках", (t) => {
  if (!existsSync(POT)) {
    t.skip("нет po/template.pot");
    return;
  }
  const pot = parsePo(readFileSync(POT, "utf8")).filter((e) => e.msgid);
  const required = pot.filter((e) => isGameText(e) && !e.flags.includes("skip"));
  assert.ok(required.length > 1000, `подозрительно мало диалоговых записей: ${required.length}`);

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
    t.diagnostic(`${lang}: dialog-записей ${required.length}, без перевода ${empty}`);
    assert.equal(empty, 0, `непереведённые dialog-строки (${empty}):\n  ${problems.join("\n  ")}`);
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
