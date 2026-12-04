/**
 * site_data.mts — данные лендинга из репозитория, а не из рук.
 *
 * Пишет `site/src/shared/config/site.generated.ts`: версию релиза, порядок
 * языков из `config/language-priority.json` и покрытие из `po/*.po`.
 * Запускается перед `npm run dev` / `npm run build` сайта (predev/prebuild),
 * поэтому страница не может разойтись с корпусом.
 *
 * CLI: node scripts/site_data.mts [--check] — --check только сверяет файл.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";

import { REPO_ROOT, loadLanguagePriority } from "./languages.mts";
import { parsePo } from "../.opencode/skills/extract-text/scripts/po_file.mts";

/** Версия страницы = версия релиза (обновляется вместе с `npm run release`). */
export const SITE_VERSION = "2026.12.04";

export interface SiteRow {
  code: string;
  name: string;
  share: number;
  filled: number;
  total: number;
  pct: number;
}

const coverage = (code: string): { filled: number; total: number } => {
  const path = join(REPO_ROOT, "po", `${code}.po`);
  if (!existsSync(path)) return { filled: 0, total: 0 };
  const entries = parsePo(readFileSync(path, "utf8")).filter((e) => e.msgid);
  const filled = entries.filter((e) => e.msgstr.trim() !== "").length;
  return { filled, total: entries.length };
};

export const siteData = (): string => {
  const priority = loadLanguagePriority(join(REPO_ROOT, "config", "language-priority.json"));
  const ordered = [...priority.languages]
    .filter((l) => l.code !== "en")
    .sort((a, b) => a.rank - b.rank);
  const rows: SiteRow[] = ordered.map((l) => {
    const { filled, total } = coverage(l.code);
    return {
      code: l.code,
      name: l.language,
      share: l.share,
      filled,
      total,
      pct: total ? Math.round((100 * filled) / total) : 0,
    };
  });
  const lines = Math.max(0, ...rows.map((r) => r.total));
  const missing = rows.reduce((sum, r) => sum + Math.max(0, r.total - r.filled), 0);
  const total = rows.reduce((sum, r) => sum + r.total, 0);
  const filled = rows.reduce((sum, r) => sum + r.filled, 0);
  const coveragePct = total ? Math.round((100 * filled) / total) : 0;
  const langs = ["en", ...rows.map((r) => r.code)];
  const potPath = join(REPO_ROOT, "po", "template.pot");
  const rich = existsSync(potPath)
    ? (readFileSync(potPath, "utf8").match(/^#\. rich_text:/gm) ?? []).length
    : 0;

  return `/**
 * АРТЕФАКТ СБОРКИ: генерируется scripts/site_data.mts из po/*.po и
 * config/language-priority.json. Руками не править — цифры обязаны совпадать
 * с корпусом, иначе лендинг врёт.
 */
export const SITE = {
  version: ${JSON.stringify(SITE_VERSION)},
  lines: ${lines},
  rich: ${rich},
  langs: ${rows.length},
  missing: ${missing},
  coverage: ${coveragePct},
  builtAt: ${JSON.stringify(new Date().toISOString().slice(0, 10))},
} as const;

export const LANGS = ${JSON.stringify(langs)} as const;

export type Lang = (typeof LANGS)[number];

export interface LanguageRow {
  readonly code: string;
  readonly name: string;
  readonly share: number;
  readonly filled: number;
  readonly total: number;
  readonly pct: number;
}

export const LANGUAGE_ROWS: readonly LanguageRow[] = ${JSON.stringify(rows, null, 2)};
`;
};

const main = (): number => {
  const out = join(REPO_ROOT, "site", "src", "shared", "config", "site.generated.ts");
  const text = siteData();
  if (process.argv.includes("--check")) {
    const current = existsSync(out) ? readFileSync(out, "utf8") : "";
    if (current !== text) {
      console.error(`site_data: ${out} устарел, запусти node scripts/site_data.mts`);
      return 1;
    }
    console.log("site_data: актуален");
    return 0;
  }
  writeFileSync(out, text, "utf8");
  const m = /lines: (\d+)[\s\S]*?coverage: (\d+)/.exec(text);
  console.log(`site_data: ${out} (${m?.[1] ?? "?"} строк, ${m?.[2] ?? "?"} %)`);
  return 0;
};

if (import.meta.filename === process.argv[1]) process.exitCode = main();
