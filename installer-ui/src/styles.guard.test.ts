import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Страж StyleX: шортхенды (`background`, `border`, `margin`, `padding`, …)
 * компилятор молча выбрасывает — правил в CSS нет, кнопки получают UA-стили
 * (белым по белому). Проверено 2026-12-01 на живом WebView2. Поэтому в стилях
 * только лонгхенды.
 */
const SRC = join(import.meta.dirname);
const SHORTHANDS =
  /^\s+(background|border|borderTop|borderRight|borderBottom|borderLeft|margin|padding|marginBlock|marginInline|paddingBlock|paddingInline)\s*:/gm;

const stylesFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return stylesFiles(path);
    return entry.name.endsWith(".styles.ts") ? [path] : [];
  });

describe("StyleX: только лонгхенды", () => {
  it("в *.styles.ts нет шортхендов, которые StyleX выбрасывает", () => {
    const offenders: string[] = [];
    for (const file of stylesFiles(SRC)) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(SHORTHANDS)) {
        offenders.push(`${file.slice(SRC.length + 1)}: ${match[0].trim()}`);
      }
    }
    expect(offenders, "замени на backgroundColor/borderWidth+Style+Color/paddingTop…").toEqual([]);
  });
});
