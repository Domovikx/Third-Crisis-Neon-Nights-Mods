/**
 * ui-language-page.mts — ЕДИНЫЙ ИСТОЧНИК макета страницы языка.
 *
 * Отсюда генерируются:
 *   • `config/ui-language-page.json` — мост для C#-рантайма (страница в игре);
 *   • `tmp/lang-page-preview/index.html` — превью для ревью в браузере
 *     (`node scripts/ui_preview.mts`).
 *
 * Правишь здесь (или просишь правку) — браузер и игра получают одно и то же.
 * Правило: никаких «вторых» размеров в C#/HTML; всё берётся из этого файла.
 */

export interface UiStrings {
  eyebrow: string;
  title: string;
  subtitle: string;
  thanks: string;
  hotkey: string;
  done: string;
  close: string;
  bug: string;
  support: string;
  qa: string;
  qaOn: string;
}

export interface UiLanguage {
  code: string;
  /** Имя на самом языке (его читает игрок, не знающий текущего языка). */
  name: string;
  /** Двухбуквенный код для правого края плитки. */
  tag: string;
}

export const UI_LANGUAGE_PAGE = {
  /** Базовое разрешение превью (в игре масштабируется CanvasScaler). */
  reference: { width: 1920, height: 1080 },

  colors: {
    backdrop: "rgba(4,5,9,0.86)",
    surface: "#0b0e16",
    plate: "#ffffff",
    plateHover: "#f4f6fb",
    plateActive: "#eceef4",
    ink: "#0b0e16",
    text: "#eaf2ff",
    muted: "#8a97ad",
    line: "rgba(234,242,255,0.10)",
    pink: "#ff2e88",
    pinkStrong: "#c71059",
    cyan: "#22e1ff",
    disabledPlate: "#e9ecf2",
    disabledInk: "#8a97ad",
    code: "#5b647a",
  },

  sizes: {
    sheetWidth: 980,
    sheetRadius: 4,
    sheetPaddingX: 26,
    sheetPaddingTop: 22,
    sheetPaddingBottom: 14,
    closeSize: 44,
    titleSize: 36,
    subtitleSize: 15,
    tileHeight: 68,
    tileGap: 12,
    tileRadius: 2,
    tilePadX: 16,
    tileNameSize: 21,
    /** Латинские имена легче: Rubik 500 рядом с Noto 500 выглядит жирнее. */
    tileNameWeightLatin: 400,
    tileNameWeightCjk: 500,
    tileTagSize: 13,
    /** CJK крупнее латиницы: иероглифы визуально мельче при том же кегле. */
    cjkScale: { zh: 1.08, ja: 1.07, ko: 1.04 },
    selectedBar: 4,
    actionHeight: 48,
    actionMinWidth: 160,
    qaHeight: 36,
    qaMinWidth: 56,
    columns: 4,
  },

  strings: {
    ru: {
      eyebrow: "Перевод · Domovikx",
      title: "Язык интерфейса",
      subtitle: "Интерфейс переключится сразу.",
      thanks: "Спасибо, что играете с нашим переводом.",
      hotkey: "F9 или Esc — закрыть",
      done: "Готово",
      close: "Закрыть",
      bug: "Сообщить об ошибке",
      support: "Поддержать перевод",
      qa: "Включить логирование",
      qaOn: "Выключить логирование",
    },
    en: {
      eyebrow: "Translation · Domovikx",
      title: "Interface language",
      subtitle: "The interface updates instantly.",
      thanks: "Thanks for playing with our translation.",
      hotkey: "F9 or Esc to close",
      done: "Done",
      close: "Close",
      bug: "Report a bug",
      support: "Support the translation",
      qa: "Включить логирование",
      qaOn: "Выключить логирование",
    },
  } satisfies Record<string, UiStrings>,

  /** Внешние действия; ссылки только на то, что реально существует. */
  actions: [
    {
      id: "bug",
      labelKey: "bug" as const,
      url: "https://github.com/Domovikx/Third-Crisis-Neon-Nights-Mods/issues/new?template=bug_report.yml",
    },
    { id: "support", labelKey: "support" as const, url: "https://boosty.to/domovikx" },
  ],

  /** Порядок как в config/language-priority.json; en — оригинал первым. */
  languages: [
    { code: "en", name: "English", tag: "EN" },
    { code: "zh", name: "简体中文", tag: "ZH" },
    { code: "ru", name: "Русский", tag: "RU" },
    { code: "es", name: "Español", tag: "ES" },
    { code: "pt", name: "Português", tag: "PT" },
    { code: "de", name: "Deutsch", tag: "DE" },
    { code: "ja", name: "日本語", tag: "JA" },
    { code: "fr", name: "Français", tag: "FR" },
    { code: "pl", name: "Polski", tag: "PL" },
    { code: "ko", name: "한국어", tag: "KO" },
    { code: "it", name: "Italiano", tag: "IT" },
  ] satisfies UiLanguage[],
} as const;

export type UiLanguagePage = typeof UI_LANGUAGE_PAGE;
