/**
 * text_filters.mts — общие фильтры пайплайна (единственный владелец).
 *
 * Порт-паритет `pipeline-common/scripts/text_filters.py` (R2-рефакторинг в
 * старом репо, логика не менялась). Контракт: общие фильтры импортируются
 * отсюда и НИКОГДА не дублируются в скиллах — правка только в этом файле.
 *
 * Отличие от Python: `str.isdigit()` заменён на ASCII-цифры (`/[0-9]/`):
 * имена Unity-компонентов всегда латиница, а поведение должно быть
 * предсказуемым (арабско-индийские цифры нам не нужны).
 */

/** Строки, которые не переводятся в принципе (сырые ключи PlayMaker/пресетов). */
export const SKIP_RAW_PREFIXES = [
  "line_",
  "expressions/",
  "separatedexpressions/",
  "Poses/",
  "expressionadditive/",
  "p>xo",
  "Other Dialogue Presets",
  "Zoey Dialogue Presets",
  "_Preset",
  "Dialogue Presets",
  "Char_",
  "Apl_",
] as const;

/** Спикеры, у которых голоса/реплики не переводятся как диалог. */
export const KNOWN_NON_SPEAKERS = new Set<string>([
  "GlowingHole",
  "GlowingHoleKeys/",
  "Narrator",
  "Confirm",
  "Other Dialogue Presets",
  "Zoey Dialogue Presets",
  "Simon",
]);

/**
 * Авто-триаж: имена ассетов и бинарный мусор получают skip при рождении.
 * Применяется ТОЛЬКО к raw/settings (UI-ish) записям, никогда к диалогам —
 * в истории может встретиться что угодно.
 */

/** Сигналы Unity-компонентов в токенах без пробелов. */
const ASSET_SUFFIXES = [
  "Renderer",
  "System",
  "Manager",
  "Controller",
  "Handler",
  "Receiver",
  "Target",
  "Pickup",
  "Link",
  "Mask",
  "Interact",
  "Effect",
  "UI",
] as const;

const ASSET_PREFIXES = ["NN", "AMS"] as const;

/** Unity-компонент/скрипт? (NNHsvRenderer, EventSystem, NodeLink2)
 *
 * Правило «любая цифра = ассет» действует только на строки БЕЗ пробелов:
 * «Zone 2» останется текстом, «Zone2» уйдёт в skip. Так же отсекаются
 * GUID/хэши и имена вида `Text (TMP)` — но не как мусор, а как ассет.
 */
export function isAssetName(s: string): boolean {
  if (!s || s.includes(" ") || s.length < 4) return false;
  if (ASSET_PREFIXES.some((p) => s.startsWith(p))) return true;
  if (ASSET_SUFFIXES.some((p) => s.endsWith(p))) return true;
  if (/[0-9]/.test(s)) return true;
  return false;
}

/** Легитимное использование процента — цифры + необязательный пробел + `%` в конце. */
const PCT_LEGIT_RX = /[0-9]+\s?%$/;

/**
 * Бинарный мусор? (Bff?D, H\?d, %IR, S5?d)
 *
 * Легитимный процент — цифры перед `%` в конце ("50%"); легитимный `?` —
 * в конце строки ("Really?"). Диалоги исключены (проверяет вызывающий).
 */
export function isGarbageFragment(s: string): boolean {
  if (!s) return false;
  if (s.includes("\\")) return true;
  if (s.includes("%") && !PCT_LEGIT_RX.test(s)) return true;
  if (s.includes("?") && !s.includes(" ") && !s.endsWith("?") && s.length <= 12) {
    // Пунктуация вроде ?!, ?..., ?? — легитимна; `?`, приклеенный к буквам
    // или символам (Bff?D, S5?d), — бинарный фрагмент.
    for (let i = 0; i < s.length; i++) {
      const next = s[i + 1];
      if (s[i] === "?" && i + 1 < s.length && !"!?.".includes(next)) return true;
    }
  }
  return false;
}

/** Пресет авто-триажа или null, если строка обычная. */
export interface AutoTriage {
  translation: string;
  skipTranslation: boolean;
}

/** Пресет для авто-триажа строк, иначе null. */
export function autoTriage(text: string): AutoTriage | null {
  if (isAssetName(text) || isGarbageFragment(text)) {
    return { translation: text, skipTranslation: true };
  }
  return null;
}

/** TMP-теги (`<color=...>`, `<font=...>`): вырезаются для проверок/длины. */
export const RICH_TAG_RX = /<[^>]+>/g;

/** Строка начинается с известного «не переводить» префикса. */
export function isSkipPrefix(s: string): boolean {
  return SKIP_RAW_PREFIXES.some((p) => s.startsWith(p));
}

export const TMP_TAGS: readonly string[] = [
  "i",
  "b",
  "u",
  "s",
  "size",
  "color",
  "alpha",
  "material",
  "link",
  "sprite",
  "pos",
  "align",
  "cspace",
  "indent",
  "line-height",
  "mspace",
  "space",
  "voffset",
  "width",
  "font",
  "mark",
  "nobr",
  "noparse",
  "page",
  "br",
];

const escapeRx = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Регекс одного TMP-тега: `<`, необязательный `/`, имя из списка, граница
 * имени (пробел/`=`/`/`/`>`), затем параметры до `>`. Регистр — как в данных
 * (`<B>` встречается), поэтому `i`.
 */
const TMP_TAG_RX = new RegExp(
  `<\\/?(?:${[...TMP_TAGS]
    .sort((a, b) => b.length - a.length)
    .map(escapeRx)
    .join("|")})(?=[\\s=/>])[^<>]*>`,
  "gi",
);

/** Убрать ТОЛЬКО известные TMP-теги; прочие `<...>` — авторский текст. */
export function stripTmpTags(s: string): string {
  return s ? s.replace(TMP_TAG_RX, "") : s;
}

/** Убрать ТОЛЬКО известные TMP-теги и обрезать пробелы по краям. */
export function stripRich(s: string): string {
  return stripTmpTags(s).trim();
}

/**
 * Реплика БЕЗ пробела, которая всё равно речь: `Yeah!`, `Cute.`, `W-What?`.
 * Зеркало Rust `is_speech_without_space` (дамп/парсер PlayMaker, 2026-11-27).
 */
export function isSpeechWithoutSpace(s: string): boolean {
  if (s.length < 3 || s.length > 60) return false;
  let letters = 0;
  let hasVowel = false;
  let hasLower = false;
  let hasReaction = false;
  let prev = "";
  for (const ch of s) {
    if (/\p{L}/u.test(ch)) {
      letters += 1;
      if ("aeiouyAEIOUYаеёиоуыэюяАЕЁИОУЫЭЮЯ".includes(ch)) hasVowel = true;
      if (ch === ch.toLowerCase() && ch !== ch.toUpperCase()) hasLower = true;
      if (prev === "." && ch === ch.toUpperCase() && ch !== ch.toLowerCase()) return false;
    } else if (".,!?~'-‑’—“…\"".includes(ch)) {
      if ("!?~…".includes(ch)) hasReaction = true;
    } else {
      return false;
    }
    prev = ch;
  }
  if (letters < 2 || !hasVowel || !hasLower) return false;
  return hasReaction || (s.endsWith(".") && letters >= 4);
}

/** JSON-объект/массив в raw-строках; `[PATIENT] …` — это текст. */
export function isJsonLike(s: string): boolean {
  const t = s.trimStart();
  if (t.startsWith("{")) return true;
  if (!t.startsWith("[")) return false;
  const next = t[1] ?? "";
  return next === "{" || next === '"' || next === "]";
}

/**
 * Токены подстановки в тексте игры: `#Имя#`, `{Имя}`, printf-стиль `%s`, `%1$d`.
 *
 * В диалогах ANToolkit это живые шаблоны: пресет `Received #ItemName#.` игра
 * собирает в `Received Iron Dagger.`, поэтому такой ключ — не текст для игрока,
 * а формат. Правило одно на весь репозиторий: potgen по нему ставит `#, skip`,
 * а переводчик проверяет, что токены не переименованы (`keepsTokens`).
 */
export const SUBST_TOKEN_RX = /#[\p{L}\p{N}_]+#|\{[\p{L}\p{N}_]+\}|%(?:\d+\$)?\d*[sdif]/gu;

/** Есть ли в строке хотя бы один токен подстановки (см. `SUBST_TOKEN_RX`). */
export function hasSubstToken(s: string): boolean {
  return /#[\p{L}\p{N}_]+#|\{[\p{L}\p{N}_]+\}|%(?:\d+\$)?\d*[sdif]/u.test(s);
}

/** Все токены подстановки в порядке появления (для сверки перевода). */
export function substTokens(s: string): string[] {
  return s.match(SUBST_TOKEN_RX) ?? [];
}
