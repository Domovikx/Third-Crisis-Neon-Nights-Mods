/**
 * Контракт рантайм-шаблонов: фразы, которые игра собирает из литералов и
 * имени/числа (`<b>[{0}]</b> has been unlocked…`). Цельной строки нет ни в
 * дампе, ни в POT, поэтому перевод живёт в `runtimeTemplates` спека, а рантайм
 * подставляет динамические части (BUG-0025, 2026-12-01).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { UI_LANGUAGE_PAGE as P } from "./ui-language-page.mts";

const ROOT = join(import.meta.dirname, "..");
const CS = join(ROOT, ".opencode", "skills", "build-translator", "source", "NeonPageData.g.cs");
const PLUGIN = join(
  ROOT,
  ".opencode",
  "skills",
  "build-translator",
  "source",
  "TranslatorPlugin.cs",
);

const CODES = P.languages.map((l) => l.code);
const TEMPLATES = P.runtimeTemplates as readonly Record<string, string>[];
const STRINGS = P.runtimeStrings as readonly Record<string, string>[];

/** Индексы `{n}` в строке; шаблон обязан идти подряд с нуля. */
function placeholders(text: string): number[] {
  return [...text.matchAll(/\{(\d)\}/g)].map((m) => Number(m[1]));
}

/** Счётчики rich-тегов: у самой игры бывают лишние `</color>`, поэтому
 *  перевод обязан лишь ПОВТОРИТЬ набор тегов английского шаблона. */
function tagCounts(text: string): string {
  const tags = ["<b>", "</b>", "<i>", "</i>", "<color=", "</color>", "<size=", "</size>"];
  return tags
    .map((tag) => {
      let n = 0;
      let at = 0;
      while ((at = text.indexOf(tag, at)) >= 0) {
        n++;
        at += tag.length;
      }
      return `${tag}=${n}`;
    })
    .join("; ");
}

function assertSameTags(en: string, text: string, where: string): void {
  assert.equal(tagCounts(text), tagCounts(en), `${where}: набор rich-тегов отличается от en`);
}

test("каждый шаблон переведён на все языки и не пуст", () => {
  assert.ok(TEMPLATES.length >= 1, "должен быть хотя бы один рантайм-шаблон");
  for (const [i, row] of TEMPLATES.entries()) {
    // Ровно все языки спека: пропущенная колонка = английский текст в игре.
    assert.deepEqual(
      Object.keys(row).sort(),
      [...CODES].sort(),
      `шаблон ${i}: неполный набор языков`,
    );
    for (const code of CODES) {
      const text = row[code];
      assert.ok(typeof text === "string" && text.trim() !== "", `шаблон ${i}: пусто для ${code}`);
      assertSameTags(row.en, text, `шаблон ${i}/${code}`);
    }
  }
});

test("наборы {n} в переводе совпадают с английским шаблоном", () => {
  for (const [i, row] of TEMPLATES.entries()) {
    const base = placeholders(row.en);
    assert.deepEqual(
      base,
      base.map((_, n) => n),
      `шаблон ${i}: плейсхолдеры должны идти подряд с {0}`,
    );
    for (const code of CODES) {
      assert.deepEqual(
        placeholders(row[code]),
        base,
        `шаблон ${i}/${code}: другой набор {n}, чем в en`,
      );
    }
  }
});

test("английские шаблоны уникальны", () => {
  const seen = new Set<string>();
  for (const row of TEMPLATES) {
    assert.ok(!seen.has(row.en), `дубль шаблона: ${row.en}`);
    seen.add(row.en);
  }
});

test("статичные рантайм-строки переведены и уникальны", () => {
  const seen = new Set<string>();
  for (const [i, row] of STRINGS.entries()) {
    assert.ok(!seen.has(row.en), `дубль runtimeStrings: ${row.en}`);
    seen.add(row.en);
    for (const code of CODES) {
      assert.ok(
        typeof row[code] === "string" && row[code].trim() !== "",
        `runtimeStrings ${i}: пусто для ${code}`,
      );
      assertSameTags(row.en, row[code], `runtimeStrings ${i}/${code}`);
    }
  }
});

test("генератор C# отдаёт все шаблоны по числу языков", () => {
  const cs = readFileSync(CS, "utf8");
  assert.match(cs, /internal static readonly string\[\]\[\] RuntimeTemplateRows/);
  const start = cs.indexOf("RuntimeTemplateRows");
  const body = cs.slice(start, cs.indexOf("};", start));
  const rows = [...body.matchAll(/new\[\] \{/g)].length;
  assert.equal(rows, TEMPLATES.length, "число строк в NeonPageData.g.cs");
});

test("рантайм умеет матчить шаблоны и переводить имя", () => {
  const src = readFileSync(PLUGIN, "utf8");
  for (const needle of [
    "TryKnownTemplate(",
    " private static bool MatchTemplate(",
    " private static string FillTemplate(",
    " private static string TranslateName(",
    "TrySignedRuntime(",
    "TryCommaList(",
    " private static string ListSeparator(",
    " private static bool TryTranslateRuntimeName(",
    " private static bool TryTranslateNameOnly(",
    "if (TryKnownTemplate(key, out value)) return true;",
  ]) {
    assert.ok(src.includes(needle), `в TranslatorPlugin.cs нет: ${needle}`);
  }
});
