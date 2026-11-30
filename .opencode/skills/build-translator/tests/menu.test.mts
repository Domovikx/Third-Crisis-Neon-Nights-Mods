/**
 * Контракты меню мода: порядок языков и CJK-типографика.
 *
 * Проверяются не «картинки», а инварианты, из-за которых панель наезжала на
 * кнопки главного меню или язык приходил в неправильном порядке:
 *
 * - порядок языков в `NeonLanguageSwitcher` = `config/language-priority.mts`
 *   (тест читает JSON-артефакт `config/language-priority.json`)
 *   (единый источник истины для любых списков языков);
 * - панель больше не живёт в свитчере: страница языка — отдельный
 *   полноэкранный модал (см. lang_page.test.mts), поэтому проверка «панель не
 *   заходит на кнопки меню» снята вместе с константами PanelW/PanelH
 *   (2026-11-30).
 * - `fonts/typography.json` содержит ровно те масштабы, что в docs/fonts.md,
 *   и покрывает все языки из language-priority.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const REPO = resolve(import.meta.dirname, "../../../..");
const SWITCHER = join(REPO, ".opencode/skills/build-translator/source/NeonLanguageSwitcher.cs");
const PRIORITY = join(REPO, "config/language-priority.json");
const TYPOGRAPHY = join(REPO, "fonts/typography.json");

interface PriorityFile {
  languages: Array<{ rank: number; code: string; language: string }>;
}

function priority(): string[] {
  const data = JSON.parse(readFileSync(PRIORITY, "utf8")) as PriorityFile;
  return [...data.languages].sort((a, b) => a.rank - b.rank).map((l) => l.code);
}

/** Коды из таблицы `Langs` в C#-исходнике, в порядке объявления. */
function switcherCodes(): string[] {
  const src = readFileSync(SWITCHER, "utf8");
  const block = src.slice(
    src.indexOf("private static readonly string[][] Langs"),
    src.indexOf("};", src.indexOf("private static readonly string[][] Langs")),
  );
  return [...block.matchAll(/new string\[\]\s*\{\s*"([a-z]{2})"/g)].map((m) => m[1]);
}

test("порядок языков в свитчере = config/language-priority.mts", () => {
  assert.deepEqual(switcherCodes(), priority());
});

test("CJK-типографика: значения и покрытие языков", () => {
  const data = JSON.parse(readFileSync(TYPOGRAPHY, "utf8")) as {
    default: { scale: number; lineHeight: number };
    languages: Record<string, { scale: number; lineHeight: number }>;
  };
  const want: Record<string, [number, number]> = {
    zh: [1.08, 1.6],
    ja: [1.07, 1.5],
    ko: [1.04, 1.5],
  };
  for (const [code, [scale, lineHeight]] of Object.entries(want)) {
    assert.deepEqual(data.languages[code], { scale, lineHeight }, `${code}: масштаб/интерлиньяж`);
  }
  for (const code of priority()) {
    assert.ok(data.languages[code], `${code}: нет записи в typography.json`);
    if (!(code in want)) assert.equal(data.languages[code].scale, 1, `${code}: латиница ×1.00`);
  }
  assert.deepEqual(data.default, { scale: 1, lineHeight: 1 }, "дефолт 1.00/1.00");
});
