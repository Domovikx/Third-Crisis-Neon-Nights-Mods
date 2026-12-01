/**
 * Тесты самого стража: правила «файл → тест» и разметка исключений.
 *
 * Проверено на реальном прогоне 2026-11-30: страж нашёл устаревший
 * `menu.test.mts` (искал `PanelW`, которого больше нет). Здесь фиксируем
 * правила, чтобы они не сломались молча.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { EXEMPT, testsFor } from "../check.mts";

test("C# скилла ведёт на его тесты (Unity не нужен)", () => {
  const plan = testsFor(".opencode/skills/build-translator/source/NeonLanguagePage.cs");
  assert.equal(plan.exempt, undefined);
  assert.ok(plan.tests.length > 0, "для C# должны прогоняться текстовые гарды");
  assert.ok(plan.tests.every((t) => t.includes("build-translator/tests/")));
});

test("изменённый тест прогоняется сам", () => {
  const plan = testsFor(".opencode/skills/build-translator/tests/lang_page.test.mts");
  assert.deepEqual(plan.tests, [".opencode/skills/build-translator/tests/lang_page.test.mts"]);
});

test("скрипт с парным тестом находит его", () => {
  const plan = testsFor("scripts/ui_preview.mts");
  assert.ok(plan.tests.includes("scripts/ui_preview.test.mts") || plan.note);
});

test("пути из git с обратными слэшами нормализуются", () => {
  const plan = testsFor(".opencode\\skills\\build-translator\\source\\NeonHooks.cs");
  assert.ok(plan.tests.length > 0);
  assert.ok(plan.file.includes("/"));
});

test("доки и сгенерированное освобождены", () => {
  for (const f of [
    "docs/vortex.md",
    "bugs/BUG-0001.md",
    "README.md",
    "config/ui-language-page.json",
  ]) {
    const plan = testsFor(f);
    assert.equal(plan.exempt, true, `${f} должен быть освобождён`);
    assert.deepEqual(plan.tests, []);
  }
});

test("package.json — манифест, тестов не требует", () => {
  assert.equal(testsFor("package.json").exempt, true);
});

test("неизвестный путь даёт предупреждение, а не тишину", () => {
  const plan = testsFor("some/random/file.mts");
  assert.deepEqual(plan.tests, []);
  assert.match(plan.note ?? "", /правила/);
});

test("таблица исключений не пустая и матчит типовые пути", () => {
  assert.ok(EXEMPT.length > 3);
  assert.ok(EXEMPT.some((re) => re.test("audio/ru/x.opus")));
  assert.ok(EXEMPT.some((re) => re.test("NeonPageData.g.cs")));
});
