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
    /** Мягкие свечения фона полноэкранной страницы (пинк/циан игры). */
    glowPink: "rgba(255,46,136,0.10)",
    glowCyan: "rgba(34,225,255,0.08)",
    /** Чип языка в стиле игровых чёрных плиток: чёрный фон, белая рамка, тень. */
    chipBg: "#07080d",
    chipBorder: "rgba(255,255,255,0.85)",
    chipText: "#ffffff",
    chipShadow: "3px 3px 0 rgba(0,0,0,0.55)",
  },

  sizes: {
    /** Полноэкранная страница: это МАКСИМАЛЬНАЯ ширина контента, не окна. */
    sheetWidth: 1180,
    sheetRadius: 4,
    sheetPaddingX: 40,
    sheetPaddingTop: 28,
    sheetPaddingBottom: 24,
    closeSize: 44,
    titleSize: 46,
    subtitleSize: 17,
    tileHeight: 88,
    tileGap: 14,
    tileRadius: 2,
    tilePadX: 18,
    tileNameSize: 27,
    /** Латинские имена легче: Rubik 500 рядом с Noto 500 выглядит жирнее. */
    tileNameWeightLatin: 400,
    tileNameWeightCjk: 500,
    tileTagSize: 14,
    /** CJK крупнее латиницы: иероглифы визуально мельче при том же кегле. */
    cjkScale: { zh: 1.08, ja: 1.07, ko: 1.04 },
    selectedBar: 6,
    chipHeight: 32,
    chipMinWidth: 80,
    chipBorderWidth: 1.5,
    chipMargin: 24,
    actionHeight: 44,
    actionMinWidth: 160,
    actionSize: 17,
    actionGap: 28,
    thanksSize: 14,
    hintSize: 13,
    qaHeight: 36,
    qaMinWidth: 56,
    columns: 4,
  },

  /**
   * Тексты страницы — на всех 11 языках (как каталог сайта: один источник).
   * Ключ — код языка; `en` — база, остальные языки обязаны быть заполнены
   * (полноту стережёт тип UiStrings: пропущенное поле = ошибка сборки).
   */
  strings: {
    en: {
      eyebrow: "Translation · Domovikx",
      title: "Interface language",
      subtitle: "The interface updates instantly.",
      thanks: "Thanks for playing with our translation.",
      hotkey: "Esc to close",
      done: "Done",
      close: "Close",
      bug: "Report a bug",
      support: "Support the translation",
      qa: "Enable logging",
      qaOn: "Disable logging",
    },
    zh: {
      eyebrow: "翻译 · Domovikx",
      title: "界面语言",
      subtitle: "界面会立即切换。",
      thanks: "感谢你用我们的翻译游玩。",
      hotkey: "Esc 关闭",
      done: "完成",
      close: "关闭",
      bug: "报告错误",
      support: "支持翻译",
      qa: "启用日志",
      qaOn: "关闭日志",
    },
    ru: {
      eyebrow: "Перевод · Domovikx",
      title: "Язык интерфейса",
      subtitle: "Интерфейс переключится сразу.",
      thanks: "Спасибо, что играете с нашим переводом.",
      hotkey: "Esc — закрыть",
      done: "Готово",
      close: "Закрыть",
      bug: "Сообщить об ошибке",
      support: "Поддержать перевод",
      qa: "Включить логирование",
      qaOn: "Выключить логирование",
    },
    es: {
      eyebrow: "Traducción · Domovikx",
      title: "Idioma de la interfaz",
      subtitle: "La interfaz cambia al instante.",
      thanks: "Gracias por jugar con nuestra traducción.",
      hotkey: "Esc para cerrar",
      done: "Listo",
      close: "Cerrar",
      bug: "Informar de un error",
      support: "Apoyar la traducción",
      qa: "Activar registro",
      qaOn: "Desactivar registro",
    },
    pt: {
      eyebrow: "Tradução · Domovikx",
      title: "Idioma da interface",
      subtitle: "A interface muda na hora.",
      thanks: "Obrigado por jogar com nossa tradução.",
      hotkey: "Esc para fechar",
      done: "Pronto",
      close: "Fechar",
      bug: "Relatar um erro",
      support: "Apoiar a tradução",
      qa: "Ativar registro",
      qaOn: "Desativar registro",
    },
    de: {
      eyebrow: "Übersetzung · Domovikx",
      title: "Sprache der Oberfläche",
      subtitle: "Die Oberfläche wechselt sofort.",
      thanks: "Danke, dass du mit unserer Übersetzung spielst.",
      hotkey: "Esc zum Schließen",
      done: "Fertig",
      close: "Schließen",
      bug: "Fehler melden",
      support: "Übersetzung unterstützen",
      qa: "Protokoll aktivieren",
      qaOn: "Protokoll deaktivieren",
    },
    ja: {
      eyebrow: "翻訳 · Domovikx",
      title: "インターフェースの言語",
      subtitle: "インターフェースはすぐに切り替わります。",
      thanks: "私たちの翻訳で遊んでくれてありがとう。",
      hotkey: "Esc で閉じる",
      done: "完了",
      close: "閉じる",
      bug: "不具合を報告",
      support: "翻訳を支援",
      qa: "ログを有効化",
      qaOn: "ログを無効化",
    },
    fr: {
      eyebrow: "Traduction · Domovikx",
      title: "Langue de l'interface",
      subtitle: "L'interface change instantanément.",
      thanks: "Merci de jouer avec notre traduction.",
      hotkey: "Échap pour fermer",
      done: "Terminé",
      close: "Fermer",
      bug: "Signaler un bug",
      support: "Soutenir la traduction",
      qa: "Activer le journal",
      qaOn: "Désactiver le journal",
    },
    pl: {
      eyebrow: "Tłumaczenie · Domovikx",
      title: "Język interfejsu",
      subtitle: "Interfejs zmieni się od razu.",
      thanks: "Dziękujemy, że grasz z naszym tłumaczeniem.",
      hotkey: "Esc — zamknij",
      done: "Gotowe",
      close: "Zamknij",
      bug: "Zgłoś błąd",
      support: "Wesprzyj tłumaczenie",
      qa: "Włącz logowanie",
      qaOn: "Wyłącz logowanie",
    },
    ko: {
      eyebrow: "번역 · Domovikx",
      title: "인터페이스 언어",
      subtitle: "인터페이스가 즉시 바뀝니다.",
      thanks: "저희 번역으로 플레이해 주셔서 감사합니다.",
      hotkey: "Esc로 닫기",
      done: "완료",
      close: "닫기",
      bug: "오류 신고",
      support: "번역 후원하기",
      qa: "로그 켜기",
      qaOn: "로그 끄기",
    },
    it: {
      eyebrow: "Traduzione · Domovikx",
      title: "Lingua dell'interfaccia",
      subtitle: "L'interfaccia cambia subito.",
      thanks: "Grazie per giocare con la nostra traduzione.",
      hotkey: "Esc per chiudere",
      done: "Fatto",
      close: "Chiudi",
      bug: "Segnala un errore",
      support: "Sostieni la traduzione",
      qa: "Attiva registro",
      qaOn: "Disattiva registro",
    },
  } satisfies Record<string, UiStrings>,

  /**
   * Строки, которые игра ставит в рантайме и которых нет ни в дампе, ни в POT
   * (`Manual`, `Log` на панели диалога). Рантайм ищет их как fallback после
   * словаря — иначе кнопки остаются английскими (2026-11-28).
   */
  runtimeStrings: [
    {
      en: "(Available in future release)",
      zh: "（将在未来版本中推出）",
      ru: "(Доступно в будущем обновлении)",
      es: "(Disponible en una futura versión)",
      pt: "(Disponível em uma versão futura)",
      de: "(In einem zukünftigen Update verfügbar)",
      ja: "（今後のアップデートで利用可能）",
      fr: "(Disponible dans une future version)",
      pl: "(Dostępne w przyszłej wersji)",
      ko: "(향후 업데이트에서 이용 가능)",
      it: "(Disponibile in una versione futura)",
    },
    {
      en: "Picture Saved to Memory Card!",
      zh: "照片已保存至基础存储卡！",
      ru: "Снимок сохранён на базовую карту памяти!",
      es: "¡Imagen guardada en la tarjeta de memoria básica!",
      pt: "Imagem salva no cartão de memória básico!",
      de: "Bild auf der Basis-Speicherkarte gespeichert!",
      ja: "写真をベーシックメモリーカードに保存しました！",
      fr: "Image enregistrée sur la carte mémoire basique !",
      pl: "Zdjęcie zapisane na podstawowej karcie pamięci!",
      ko: "사진이 기본 메모리 카드에 저장되었습니다!",
      it: "Immagine salvata sulla scheda di memoria base!",
    },
    {
      en: "Picture Saved to Advanced Memory Card!",
      zh: "照片已保存至高级存储卡！",
      ru: "Снимок сохранён на улучшенную карту памяти!",
      es: "¡Imagen guardada en la tarjeta de memoria avanzada!",
      pt: "Imagem salva no cartão de memória avançado!",
      de: "Bild auf der Advanced-Speicherkarte gespeichert!",
      ja: "写真をアドバンスメモリーカードに保存しました！",
      fr: "Image enregistrée sur la carte mémoire avancée !",
      pl: "Zdjęcie zapisane na zaawansowanej karcie pamięci!",
      ko: "사진이 고급 메모리 카드에 저장되었습니다!",
      it: "Immagine salvata sulla scheda di memoria avanzata!",
    },
    {
      en: "Picture Saved to Master Memory Card!",
      zh: "照片已保存至大师存储卡！",
      ru: "Снимок сохранён на мастер-карту памяти!",
      es: "¡Imagen guardada en la tarjeta de memoria maestra!",
      pt: "Imagem salva no cartão de memória master!",
      de: "Bild auf der Master-Speicherkarte gespeichert!",
      ja: "写真をマスターメモリーカードに保存しました！",
      fr: "Image enregistrée sur la carte mémoire maître !",
      pl: "Zdjęcie zapisane na mistrzowskiej karcie pamięci!",
      ko: "사진이 마스터 메모리 카드에 저장되었습니다!",
      it: "Immagine salvata sulla scheda di memoria master!",
    },
    {
      en: "Capacity",
      zh: "容量",
      ru: "Ёмкость",
      es: "Capacidad",
      pt: "Capacidade",
      de: "Kapazität",
      ja: "容量",
      fr: "Capacité",
      pl: "Pojemność",
      ko: "용량",
      it: "Capacità",
    },
    {
      en: "Autosave",
      zh: "自动存档",
      ru: "Автосохранение",
      es: "Guardado automático",
      pt: "Salvamento automático",
      de: "Autospeichern",
      ja: "オートセーブ",
      fr: "Sauvegarde auto",
      pl: "Autozapis",
      ko: "자동 저장",
      it: "Salvataggio automatico",
    },
    {
      en: "Save",
      zh: "存档",
      ru: "Сохранение",
      es: "Guardado",
      pt: "Salvamento",
      de: "Speichern",
      ja: "セーブ",
      fr: "Sauvegarde",
      pl: "Zapis",
      ko: "저장",
      it: "Salvataggio",
    },
    {
      en: "CH.",
      zh: "章",
      ru: "ГЛ.",
      es: "CAP.",
      pt: "CAP.",
      de: "KAP.",
      ja: "章",
      fr: "CH.",
      pl: "ROZ.",
      ko: "챕터",
      it: "CAP.",
    },
    {
      en: "by",
      zh: "作者",
      ru: "от",
      es: "por",
      pt: "por",
      de: "von",
      ja: "作",
      fr: "par",
      pl: "autor",
      ko: "제작",
      it: "di",
    },
    {
      en: "Manual",
      zh: "手动",
      ru: "Вручную",
      es: "Manual",
      pt: "Manual",
      de: "Manuell",
      ja: "手動",
      fr: "Manuel",
      pl: "Ręcznie",
      ko: "수동",
      it: "Manuale",
    },
    {
      en: "Perversion",
      zh: "淫乱",
      ru: "Разврат",
      es: "Perversión",
      pt: "Perversão",
      de: "Perversion",
      ja: "淫乱",
      fr: "Perversion",
      pl: "Perversja",
      ko: "변태",
      it: "Perversione",
    },
    {
      en: "Chapter",
      zh: "第",
      ru: "Глава",
      es: "Capítulo",
      pt: "Capítulo",
      de: "Kapitel",
      ja: "第",
      fr: "Chapitre",
      pl: "Rozdział",
      ko: "챕터",
      it: "Capitolo",
    },
    {
      en: "Log",
      zh: "记录",
      ru: "Журнал",
      es: "Registro",
      pt: "Registro",
      de: "Protokoll",
      ja: "ログ",
      fr: "Journal",
      pl: "Dziennik",
      ko: "로그",
      it: "Registro",
    },
  ] satisfies Record<string, string>[],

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
