import { expect, test } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { CATALOGUE } from "../src/shared/config/i18n.locales";
import { localize } from "../src/shared/config/i18n.types";
import { LANGS } from "../src/shared/config/languages";

/**
 * Механическая перепроверка локалей: 11 языков, ключ = английский текст.
 * TypeScript проверяет полноту языка; здесь — пустые строки, плейсхолдеры и
 * мёртвые ключи (в коде не используется).
 */
const SRC_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const NON_EN = LANGS.filter((lang) => lang !== "en");
type Trans = Record<string, string>;

const isTrans = (value: unknown): value is Trans => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return NON_EN.every((lang) => typeof record[lang] === "string");
};

const leaves: Array<[string, Trans]> = [];
const collect = (node: unknown, key?: string): void => {
  if (isTrans(node) && key) {
    leaves.push([key, node]);
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) collect(item, key);
    return;
  }
  if (typeof node === "object" && node !== null) {
    for (const [childKey, value] of Object.entries(node as Record<string, unknown>))
      collect(value, childKey);
  }
};
collect(CATALOGUE);

const tokens = (text: string): string[] =>
  [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();

test.describe("локали: механическая перепроверка", () => {
  test("ключей достаточно и у каждого есть все 10 переводов", () => {
    expect(leaves.length).toBeGreaterThan(60);
    for (const [key, dict] of leaves) {
      for (const lang of NON_EN) {
        expect(typeof dict[lang], `${key.slice(0, 30)}… / ${lang}`).toBe("string");
      }
    }
  });

  test("нет пустых строк", () => {
    for (const [key, dict] of leaves) {
      for (const lang of NON_EN)
        expect(dict[lang].trim(), `${key.slice(0, 30)}… / ${lang}`).not.toBe("");
    }
  });

  test("плейсхолдеры {x} сохранены во всех языках", () => {
    for (const [key, dict] of leaves) {
      const expected = tokens(key);
      if (!expected.length) continue;
      for (const lang of NON_EN) {
        expect(tokens(dict[lang]), `${key.slice(0, 40)} / ${lang}`).toEqual(expected);
      }
    }
  });

  test("нет мёртвых ключей: каждый ключ-текст упоминается в коде", () => {
    const readAll = (dir: string): string =>
      readdirSync(dir, { withFileTypes: true })
        .map((entry) => {
          const path = join(dir, entry.name);
          if (entry.isDirectory()) return readAll(path);
          if (!/\.(ts|tsx)$/.test(entry.name) || entry.name === "i18n.locales.ts") return "";
          return readFileSync(path, "utf8");
        })
        .join("\n");
    const src = readAll(SRC_DIR);
    const missing = leaves
      .map(([key]) => key)
      .filter(
        (key) =>
          !src.includes(JSON.stringify(key)) &&
          !src.includes(`'${key}'`) &&
          !src.includes(`\`${key}\``),
      );
    expect(missing, "ключ не используется в коде").toEqual([]);
  });

  test("в пользовательских текстах нет F9 (хоткей удалён)", () => {
    for (const [key, dict] of leaves) {
      // Старый менеджер — единственное место, где F9 упомянут намеренно:
      // это предупреждение, что старый ярлык всё ещё про него пишет.
      if (key.includes("older manager")) continue;
      expect(key, `ключ с F9: ${key}`).not.toMatch(/\bF9\b/);
      for (const lang of NON_EN) {
        expect(dict[lang], `${key.slice(0, 30)}… / ${lang}`).not.toMatch(/\bF9\b/);
      }
    }
  });

  test("localize отдаёт строку для каждого языка и ключа", () => {
    for (const lang of LANGS) {
      const messages = localize(CATALOGUE, lang) as unknown as Record<string, string>;
      for (const [key] of leaves)
        expect(typeof messages[key], `${lang}: ${key.slice(0, 30)}`).toBe("string");
    }
  });
});
