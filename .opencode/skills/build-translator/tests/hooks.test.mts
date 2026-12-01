/**
 * Гарды на хуки рантайма: без этих перехватов часть UI живёт по-английски
 * до скана (пауза, настройки, клоны префабов). Проверено 2026-11-30 —
 * каждый пункт закрывал реальный баг, поэтому тест стережёт, чтобы их
 * случайно не удалили при рефакторинге.
 *
 * Unity не нужен: проверяем исходники.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const REPO = resolve(import.meta.dirname, "../../../..");
const HOOKS = join(REPO, ".opencode/skills/build-translator/source/NeonHooks.cs");
const PLUGIN = join(REPO, ".opencode/skills/build-translator/source/TranslatorPlugin.cs");

function src(path: string): string {
  return readFileSync(path, "utf8");
}

test("хуки записи текста TMP на месте", () => {
  const s = src(HOOKS);
  for (const sig of [
    '"set_text"',
    '"SetText", new Type[] { typeof(string) }',
    '"SetText", new Type[] { typeof(string), typeof(bool) }',
    '"SetText", new Type[] { typeof(System.Text.StringBuilder) }',
    '"SetText", new Type[] { typeof(char[]) }',
    '"SetText", new Type[] { typeof(char[]), typeof(int), typeof(int) }',
    '"SetCharArray", new Type[] { typeof(char[]) }',
    '"SetCharArray", new Type[] { typeof(char[]), typeof(int), typeof(int) }',
  ]) {
    assert.ok(s.includes(sig), `пропал хук ${sig}`);
  }
});

test("хуки включения и клонирования на месте", () => {
  const s = src(HOOKS);
  assert.ok(
    s.includes('[HarmonyPatch(typeof(UnityEngine.UI.Graphic), "OnEnable")]'),
    "Graphic.OnEnable",
  );
  assert.ok(s.includes('[HarmonyPatch(typeof(TextMeshProUGUI), "OnEnable")]'), "TMP OnEnable");
  assert.ok(s.includes('[HarmonyPatch(typeof(TMPro.TextMeshPro), "OnEnable")]'), "3D TMP OnEnable");
  assert.ok(s.includes('"Instantiate"'), "Instantiate-хук");
  assert.ok(s.includes('"SetVerticesDirty"'), "SetVerticesDirty");
  assert.ok(s.includes('"SetLayoutDirty"'), "SetLayoutDirty");
});

test("финальный проход перед мешами и legacy-перевод на месте", () => {
  const p = src(PLUGIN);
  assert.ok(src(HOOKS).includes("TMP_UpdateManager"), "патч DoRebuilds");
  assert.ok(p.includes("TranslateLegacyNow"), "legacy UI.Text");
  assert.ok(p.includes("RenderTimePass"), "проход перед мешами");
  // Канвасный обход больше не нужен: всё делает Graphic.OnEnable.
  assert.ok(!p.includes("ScanCanvasesForNewTexts"), "канвасный обход должен быть удалён");
});

test("кэш добивки не даёт гонять TryTranslate каждый кадр", () => {
  const p = src(PLUGIN);
  assert.ok(p.includes("_sweepSeen.TryGetValue(c, out seenCur)"), "кэш по тексту");
});
