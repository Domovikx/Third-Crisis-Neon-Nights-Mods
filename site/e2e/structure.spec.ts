import { expect, test } from "@playwright/test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Структурные правила FSD-сайта (как в TSSR): стили, иконки, локали, testid. */
const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const ICONS = join(SRC, "shared", "ui", "icons.tsx");
const LOCALES = join(SRC, "shared", "config", "i18n.locales.ts");

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walk(path);
    return /\.(ts|tsx)$/.test(entry.name) ? [path] : [];
  });

const FILES = walk(SRC);
const COMPONENTS = FILES.filter((file) => file.endsWith(".tsx"));
const STYLES = FILES.filter((file) => file.endsWith(".styles.ts"));
const read = (file: string): string => readFileSync(file, "utf-8");

test.describe("структура сайта: стили и иконки", () => {
  test("stylex.create только в *.styles.ts", () => {
    const offenders = COMPONENTS.filter((file) => read(file).includes("stylex.create"));
    expect(offenders, "вынеси стили в соседний <Компонент>.styles.ts").toEqual([]);
  });

  test("каждый *.styles.ts экспортирует styles и импортируется своим компонентом", () => {
    for (const stylesFile of STYLES) {
      expect(read(stylesFile), `${basename(stylesFile)}: нет export const styles`).toContain(
        "export const styles",
      );
      const component = stylesFile.replace(/\.styles\.ts$/, ".tsx");
      expect(existsSync(component), `${basename(stylesFile)}: нет компонента`).toBe(true);
      const importLine = `from "./${basename(stylesFile, ".styles.ts")}.styles"`;
      expect(read(component), `${basename(component)}: не импортирует стили`).toContain(importLine);
    }
  });

  test("className собирается через cx: stylex.props в компонентах не пишем", () => {
    const offenders = COMPONENTS.filter(
      (file) => basename(file) !== "cx.ts" && read(file).includes("stylex.props("),
    );
    expect(offenders, "используй className={cx(styles.x)}").toEqual([]);
  });

  test("i18n.locales.ts — только тексты: один import и один export", () => {
    const text = read(LOCALES);
    expect(text, "в локалях появилась логика").not.toContain("=>");
    expect(text.match(/^export /gm) ?? [], "в локалях больше одного export").toHaveLength(1);
    expect(text, "export должен быть CATALOGUE").toContain("export const CATALOGUE = dict({");
    const imports = text.match(/^import .*$/gm) ?? [];
    expect(imports).toEqual(['import { dict } from "./i18n.types";']);
  });

  test("data-testid: ROOT = имя компонента, id собираются от него", () => {
    const components = FILES.filter(
      (file) => file.endsWith(".tsx") && /widgets|features/.test(file),
    );
    const problems: string[] = [];
    for (const file of components) {
      const text = read(file);
      const component = /^export const (\w+) = (?:\(|[^=]+=>)/m.exec(text)?.[1];
      if (!component) continue;
      const root = /^export const ROOT = "([^"]+)";$/m.exec(text)?.[1];
      if (root !== component)
        problems.push(`${basename(file)}: ROOT «${root ?? "нет"}» != «${component}»`);
      for (const m of text.matchAll(/data-testid="([^"]+)"/g))
        problems.push(`${basename(file)}: литеральный id «${m[1]}»`);
    }
    expect(problems, "id собираются как `${ROOT}--часть`").toEqual([]);
  });

  test("все SVG-иконки — в shared/ui/icons.tsx", () => {
    const offenders = COMPONENTS.filter((file) => file !== ICONS && read(file).includes("<svg"));
    expect(offenders, "иконки собираем в shared/ui/icons.tsx").toEqual([]);
    const icons = read(ICONS);
    for (const name of [
      "SteamIcon",
      "GitHubIcon",
      "HeartIcon",
      "WarningIcon",
      "DownloadIcon",
      "GlobeIcon",
    ]) {
      expect(icons, `icons.tsx: нет ${name}`).toContain(`export const ${name}`);
    }
  });
});
