import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import { STORAGE_KEYS } from "./constants";
import { CATALOGUE } from "./i18n.locales";
import { localize } from "./i18n.types";
import type { Localized } from "./i18n.types";
import { LANGS } from "./languages";
import type { Lang } from "./languages";

export type { Lang };
export { LANGS };

/** Дефолт — английский; остальное — по языку браузера. */
export const DEFAULT_LANG: Lang = "en";

export const LANG_LABELS: Record<Lang, string> = {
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

const STORAGE_KEY = STORAGE_KEYS.lang;

const detectByBrowser = (): Lang | null => {
  if (typeof navigator === "undefined") return null;
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const l of langs) {
    if (typeof l !== "string") continue;
    const p = l.toLowerCase().split("-")[0];
    if (!p) continue;
    if (p === "zh") return "zh";
    if ((LANGS as readonly string[]).includes(p)) return p as Lang;
  }
  return null;
};

const getInitialLang = (): Lang => {
  const saved = typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
  if (LANGS.includes(saved as Lang)) return saved as Lang;
  return detectByBrowser() ?? DEFAULT_LANG;
};

/** Форма сообщений одного языка (ресурсы i18next). */
export type Messages = Localized<typeof CATALOGUE>;

/** Ключи каталога плоским юнионом: ими типизированы t() и tPhrase(). */
export type MessageKey = keyof typeof CATALOGUE;

export const MESSAGES = Object.fromEntries(
  LANGS.map((lang) => [lang, localize(CATALOGUE, lang)]),
) as Record<Lang, Messages>;

void i18n.use(initReactI18next).init({
  resources: Object.fromEntries(LANGS.map((lang) => [lang, { translation: MESSAGES[lang] }])),
  // Ключ = английский текст, в нём есть точки: иначе i18next резал бы путь.
  keySeparator: false,
  nsSeparator: false,
  lng: getInitialLang(),
  fallbackLng: DEFAULT_LANG,
  supportedLngs: [...LANGS],
  nonExplicitSupportedLngs: true,
  load: "languageOnly",
  interpolation: {
    escapeValue: false,
    // Тексты используют `{langs}`, `{version}` (не `{{…}}`).
    prefix: "{",
    suffix: "}",
  },
});

export const setLang = (lang: Lang): void => {
  localStorage.setItem(STORAGE_KEY, lang);
  void i18n.changeLanguage(lang);
};

/** Синхронизация title/description/lang со сменой языка. */
export const syncDocumentMeta = (): void => {
  document.documentElement.lang = i18n.language;
  document.title = tPhrase("NeonTranslatorDX — ten languages for Third Crisis: Neon Nights");
  const description = document.querySelector('meta[name="description"]');
  if (description) {
    description.setAttribute(
      "content",
      tPhrase(
        "Unofficial text translation of Third Crisis: Neon Nights into ten languages. Game files stay untouched, and the language is picked with the language chip in the bottom-right corner of the game.",
      ),
    );
  }
};

const translateRaw = (
  i18n as unknown as { t: (key: string, vars?: Record<string, string>) => string }
).t;

/** Перевод текста-ключа; `vars` — подстановки `{name}`. */
export const tPhrase = (text: MessageKey, vars?: Record<string, string>): string =>
  translateRaw(text, vars);

export { i18n };
