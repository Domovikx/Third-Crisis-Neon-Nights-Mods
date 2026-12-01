/**
 * Локали интерфейса менеджера — 11 языков (en + 10 переводов).
 *
 * Тексты — в `i18n.locales.ts` (ключ = смысл, английское значение = эталон).
 * Порядок языков — из `config/language-priority.json`, как в моде и на сайте.
 */

import { TRANSLATIONS, type UiLocale } from "./i18n.locales";

export type Locale = UiLocale;
export type MessageKey = keyof typeof TRANSLATIONS;

export const MESSAGES = TRANSLATIONS;

/** Порядок как в игре/на сайте: en, zh, ru, es, pt, de, ja, fr, pl, ko, it. */
export const LOCALES: Locale[] = ["en", "zh", "ru", "es", "pt", "de", "ja", "fr", "pl", "ko", "it"];

/** Названия языков на самих языках — для переключателя. */
export const LOCALE_LABELS: Record<Locale, string> = {
  en: "English",
  zh: "中文",
  ru: "Русский",
  es: "Español",
  pt: "Português",
  de: "Deutsch",
  ja: "日本語",
  fr: "Français",
  pl: "Polski",
  ko: "한국어",
  it: "Italiano",
};

const LOCALE_KEY = "tcnn-manager-locale";

/** Сохранённый выбор языка (localStorage); SSR/WebView без storage — null. */
export function savedLocale(): Locale | null {
  try {
    const value = globalThis.localStorage?.getItem(LOCALE_KEY);
    return value && (LOCALES as readonly string[]).includes(value) ? (value as Locale) : null;
  } catch {
    return null;
  }
}

/** Запомнить выбор пользователя. */
export function persistLocale(locale: Locale): void {
  try {
    globalThis.localStorage?.setItem(LOCALE_KEY, locale);
  } catch {
    /* приватный режим — просто не запоминаем */
  }
}

const TRANSLATE_KEY = "tcnn-manager-translate-lang";

/** Сохранённый язык перевода (отдельно от языка интерфейса). */
export function savedTranslateLang(): Locale | null {
  try {
    const value = globalThis.localStorage?.getItem(TRANSLATE_KEY);
    return value && (LOCALES as readonly string[]).includes(value) ? (value as Locale) : null;
  } catch {
    return null;
  }
}

/** Запомнить язык перевода. */
export function persistTranslateLang(locale: Locale | null): void {
  try {
    if (locale) globalThis.localStorage?.setItem(TRANSLATE_KEY, locale);
    else globalThis.localStorage?.removeItem(TRANSLATE_KEY);
  } catch {
    /* приватный режим — просто не запоминаем */
  }
}

/** Название языка на нём самом (Deutsch, а не DE) — иначе путаница с UI. */
export function localeLabel(code: string): string {
  return (LOCALE_LABELS as Record<string, string>)[code] ?? code.toUpperCase();
}

/**
 * Языки перевода из пакета: без `en` (оригинал, словаря нет) и в порядке
 * приоритета из `config/language-priority.json` (= LOCALES).
 */
export function translateLangs(langs: readonly string[]): Locale[] {
  const available = new Set(langs);
  return LOCALES.filter((code) => code !== "en" && available.has(code));
}

export type Vars = Record<string, string | number>;

/** Перевод строки с подстановкой `{name}`. */
export function t(locale: Locale, key: MessageKey, vars: Vars = {}): string {
  const template = MESSAGES[key]?.[locale] ?? MESSAGES[key]?.en ?? String(key);
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  );
}

/** Коды ошибок Rust (`CoreError::wire`) → ключи словаря. */
const ERROR_KEYS: Record<string, MessageKey> = {
  "payload-missing": "errPayloadMissing",
  "lang-unavailable": "errLangUnavailable",
  "game-invalid": "errGameInvalid",
  "manifest-missing": "errManifestMissing",
  "manifest-invalid": "errManifestInvalid",
  "unsafe-path": "errUnsafePath",
  io: "errIo",
};

/** Разобрать `код: подробность`; код без двоеточия считается целым кодом. */
export function parseError(raw: string): { code: string; detail: string } {
  const index = raw.indexOf(": ");
  if (index === -1) return { code: raw, detail: "" };
  return { code: raw.slice(0, index), detail: raw.slice(index + 2) };
}

/** Локализованный текст ошибки по коду. */
export function errorText(locale: Locale, raw: string): string {
  const { code, detail } = parseError(raw);
  const key = ERROR_KEYS[code];
  if (key) return t(locale, key);
  return t(locale, "errUnknown", { detail: detail || code });
}
