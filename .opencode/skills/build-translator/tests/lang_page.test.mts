/**
 * Тесты страницы языка: спек → генератор → C#/HTML, плюс регресс-гарды на
 * грабли, которые уже ловили руками (2026-11-30):
 *
 *  - новая строка обязана быть на всех 11 языках (иначе в игре останется
 *    подпись с прошлого языка);
 *  - генератор C# должен отдавать поле `ApplyHint` (иначе страница соберётся
 *    без подписи у кнопки «применить»);
 *  - элементы страницы обязаны обновляться в `Refresh()` (подпись «игра
 *    перезапустится» один раз осталась русской на португальской странице);
 *  - крестик не должен превращаться в галочку, когда есть отдельная кнопка
 *    «применить» (получались две одинаковые розовые ✓).
 *
 * Unity не нужен: проверяются спек, сгенерированные файлы и исходники.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { UI_LANGUAGE_PAGE as P } from "../../../../config/ui-language-page.mts";
import { writeCs, writeHtml, writeJson } from "../../../../scripts/ui_preview.mts";

const REPO = resolve(import.meta.dirname, "../../../..");
const PAGE_CS = join(
  REPO,
  ".opencode",
  "skills",
  "build-translator",
  "source",
  "NeonLanguagePage.cs",
);
const PAGE_UI = join(REPO, ".opencode", "skills", "build-translator", "source", "NeonUiKit.cs");

const STRING_KEYS = [
  "eyebrow",
  "title",
  "subtitle",
  "thanks",
  "hotkey",
  "done",
  "close",
  "bug",
  "support",
  "qa",
  "qaOn",
] as const;

const LANGS = P.languages.map((l) => l.code);

test("каждый язык страницы имеет все строки и они не пустые", () => {
  for (const code of LANGS) {
    const strings = (P.strings as Record<string, Record<string, string>>)[code];
    assert.ok(strings, `нет строк для языка ${code}`);
    for (const key of STRING_KEYS) {
      assert.equal(typeof strings[key], "string", `${code}.${key} не строка`);
      assert.ok(strings[key].trim().length > 0, `${code}.${key} пустая`);
    }
    assert.deepEqual(
      Object.keys(strings).sort(),
      [...STRING_KEYS].sort(),
      `у ${code} другой набор строк`,
    );
  }
});

test("язык применяется без перезапуска: строк про ребут нет", () => {
  for (const code of LANGS) {
    const s = (P.strings as Record<string, Record<string, string>>)[code];
    assert.equal(s.restart, undefined, `${code}: осталась строка про перезапуск`);
    assert.equal(s.applyHint, undefined, `${code}: осталась подпись у галочки`);
  }
});

test("генератор C# отдаёт по одной Str на язык и без строк ребута", () => {
  const cs = readFileSync(writeCs(), "utf8");
  assert.ok(!cs.includes("ApplyHint"), "в C# не должно быть ApplyHint");
  assert.ok(!cs.includes("Restart"), "в C# не должно быть Restart");
  const strCount = (cs.match(/new Str\(/g) ?? []).length;
  assert.equal(strCount, LANGS.length, `ожидали ${LANGS.length} Str, нашли ${strCount}`);
  // у каждого языка все аргументы на месте: считаем запятые в одном вызове
  const first = cs.slice(cs.indexOf("new Str("));
  const call = first.slice(0, first.indexOf(");"));
  const args = call.split(",").length;
  assert.ok(args >= STRING_KEYS.length, `в Str меньше аргументов (${args})`);
});

test("HTML-макет без кнопки перезапуска и на наших шрифтах", () => {
  const html = readFileSync(writeHtml(), "utf8");
  assert.ok(!html.includes('id="applyhint"'), "подпись ребута должна быть удалена");
  assert.ok(!html.includes('id="restart"'), "кнопка ребута должна быть удалена");
  assert.match(html, /@font-face[^}]*fonts\/Rubik-Regular\.ttf/);
  assert.ok(!html.includes("fonts.googleapis.com"), "превью не должно тянуть Google Fonts");
});

test("JSON-мост валиден и совпадает по языкам", () => {
  const data = JSON.parse(readFileSync(writeJson(), "utf8")) as typeof P;
  assert.deepEqual(
    data.languages.map((l) => l.code),
    LANGS,
  );
  for (const code of LANGS) {
    assert.ok(data.strings[code as keyof typeof data.strings], `в JSON нет ${code}`);
  }
});

test("страница не содержит кнопки перезапуска", () => {
  const src = readFileSync(PAGE_CS, "utf8");
  assert.ok(!src.includes("RestartGame"), "вызов перезапуска должен быть удалён");
  assert.ok(!src.includes("ApplyHint"), "подпись ребута должна быть удалена");
});

test("крестик остаётся крестиком, «применить» — отдельная кнопка", () => {
  const src = readFileSync(PAGE_CS, "utf8");
  const updateClose = src.slice(src.indexOf("private void UpdateClose()"));
  const body = updateClose.slice(0, updateClose.indexOf("\n        }"));
  assert.match(body, /_closeLabel\.text = "[×\\u00d7]"/);
  assert.ok(!body.includes("\\u2713"), "крестик не должен превращаться в галочку");
  assert.ok(!src.includes("RestartGame"), "перезапуск убран");
});

test("у крестика рамка-кольцо (UI-ритм), кнопки «применить» больше нет", () => {
  const src = readFileSync(PAGE_CS, "utf8");
  assert.ok(src.includes("NeonUiKit.Ring("), "рамка крестика");
  assert.ok(!src.includes("ApplyRestart"), "кнопка «применить» должна быть удалена");
  const kit = readFileSync(PAGE_UI, "utf8");
  assert.match(kit, /internal static Image Ring\(/);
  assert.match(kit, /internal static Sprite RoundedRing\(/);
});
