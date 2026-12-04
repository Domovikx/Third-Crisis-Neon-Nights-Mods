/**
 * АРТЕФАКТ СБОРКИ: генерируется scripts/site_data.mts из po/*.po и
 * config/language-priority.json. Руками не править — цифры обязаны совпадать
 * с корпусом, иначе лендинг врёт.
 */
export const SITE = {
  version: "2026.12.04",
  lines: 17388,
  rich: 2721,
  langs: 10,
  missing: 0,
  coverage: 100,
  builtAt: "2026-12-04",
} as const;

export const LANGS = ["en","zh","ru","es","pt","de","ja","fr","pl","ko","it"] as const;

export type Lang = (typeof LANGS)[number];

export interface LanguageRow {
  readonly code: string;
  readonly name: string;
  readonly share: number;
  readonly filled: number;
  readonly total: number;
  readonly pct: number;
}

export const LANGUAGE_ROWS: readonly LanguageRow[] = [
  {
    "code": "zh",
    "name": "Chinese",
    "share": 23.28,
    "filled": 17388,
    "total": 17388,
    "pct": 100
  },
  {
    "code": "ru",
    "name": "Russian",
    "share": 10.14,
    "filled": 17388,
    "total": 17388,
    "pct": 100
  },
  {
    "code": "es",
    "name": "Spanish",
    "share": 5.72,
    "filled": 17388,
    "total": 17388,
    "pct": 100
  },
  {
    "code": "pt",
    "name": "Portuguese",
    "share": 4.65,
    "filled": 17388,
    "total": 17388,
    "pct": 100
  },
  {
    "code": "de",
    "name": "German",
    "share": 2.89,
    "filled": 17388,
    "total": 17388,
    "pct": 100
  },
  {
    "code": "ja",
    "name": "Japanese",
    "share": 2.47,
    "filled": 17388,
    "total": 17388,
    "pct": 100
  },
  {
    "code": "fr",
    "name": "French",
    "share": 2.41,
    "filled": 17388,
    "total": 17388,
    "pct": 100
  },
  {
    "code": "pl",
    "name": "Polish",
    "share": 1.73,
    "filled": 17388,
    "total": 17388,
    "pct": 100
  },
  {
    "code": "ko",
    "name": "Korean",
    "share": 1.36,
    "filled": 17388,
    "total": 17388,
    "pct": 100
  },
  {
    "code": "it",
    "name": "Italian",
    "share": 0.64,
    "filled": 17388,
    "total": 17388,
    "pct": 100
  }
];
