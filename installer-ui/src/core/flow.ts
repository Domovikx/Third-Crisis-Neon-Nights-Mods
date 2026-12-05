/**
 * Состояние менеджера — чистый reducer: никаких вызовов Tauri, всё проверяется
 * юнит-тестом. Побочные эффекты живут в `hooks/useManager.ts`.
 *
 * Окно одно (решение владельца 2026-12-02): установка, прогресс, результат и
 * удаление происходят на том же экране, никаких переходов между окнами.
 */

import { LOCALES, type Locale } from "@/i18n";

import type {
  GameInfo,
  InstallProgress,
  InstallResult,
  LegacyManagerStatus,
  LegacyRemoveResult,
  ManagerCopyStatus,
  ModOperation,
  PayloadProgress,
  PayloadStatus,
  StatusResult,
  UninstallResult,
  VerifyResult,
} from "./types";

export interface ManagerState {
  locale: Locale;
  game: GameInfo | null;
  /** Статус мода (null — игра не найдена или ещё не спросили). */
  status: StatusResult | null;
  payload: PayloadStatus | null;
  detecting: boolean;
  /** Поиск хотя бы раз завершился: до этого «не найдена» не показываем. */
  detectTried: boolean;
  /** Ошибка проверки выбранной вручную папки (код). */
  folderError: string | null;
  /** Чего не хватает в выбранной папке (маркеры). */
  folderMissing: string[];
  busy: boolean;
  /** Ошибка текущей операции (код из Rust). */
  error: string | null;
  /** Какая операция идёт/шла последней. */
  op: ModOperation | null;
  progress: InstallProgress | null;
  /** Скачивание/распаковка пакета перед установкой. */
  payloadProgress: PayloadProgress | null;
  result: InstallResult | null;
  uninstall: UninstallResult | null;
  verify: VerifyResult | null;
  /** Путь к созданному ярлыку (null — ещё не создавали). */
  shortcut: string | null;
  /** Ошибка создания ярлыка (не путать с ошибкой установки). */
  shortcutError: string | null;
  /** Копия менеджера в профиле (стартовая строка вместо модалки). */
  managerCopy: ManagerCopyStatus | null;
  /** Найденный старый NSIS-менеджер (BUG-0056). */
  legacy: LegacyManagerStatus | null;
  /** Человек отложил удаление: показываем напоминание про F9. */
  legacyDismissed: boolean;
  /** Идёт удаление старого менеджера. */
  legacyRemoving: boolean;
  /** Итог удаления старого менеджера. */
  legacyResult: LegacyRemoveResult | null;
}

export type ManagerAction =
  | { type: "setLocale"; locale: Locale }
  | { type: "payload"; payload: PayloadStatus }
  | { type: "refreshStart" }
  | { type: "refreshDone"; game: GameInfo | null; status: StatusResult | null }
  | { type: "probeDone"; game: GameInfo; status: StatusResult }
  | { type: "probeFailed"; code: string; missing: string[] }
  | { type: "opStart"; op: ModOperation }
  | { type: "progress"; progress: InstallProgress }
  | { type: "payloadProgress"; progress: PayloadProgress }
  | { type: "opDone"; op: ModOperation; result: InstallResult }
  | { type: "uninstallStart" }
  | { type: "uninstallDone"; result: UninstallResult }
  | { type: "verifyStart" }
  | { type: "verifyDone"; result: VerifyResult }
  | { type: "shortcutStart" }
  | { type: "shortcutDone"; path: string }
  | { type: "shortcutFail"; code: string }
  | { type: "managerCopy"; copy: ManagerCopyStatus }
  | { type: "legacy"; legacy: LegacyManagerStatus }
  | { type: "legacyDismiss" }
  | { type: "legacyRemoveStart" }
  | { type: "legacyRemoveDone"; result: LegacyRemoveResult }
  | { type: "fail"; code: string }
  | { type: "clearError" };

export function initialState(locale: Locale = "en"): ManagerState {
  return {
    locale,
    game: null,
    status: null,
    payload: null,
    // Первый кадр — «ищем игру», а не «игра не найдена»: иначе окно мигает
    // худшим сценарием на каждом запуске (рецензия первого запуска).
    detecting: true,
    detectTried: false,
    folderError: null,
    folderMissing: [],
    busy: false,
    error: null,
    op: null,
    progress: null,
    payloadProgress: null,
    result: null,
    uninstall: null,
    verify: null,
    shortcut: null,
    shortcutError: null,
    managerCopy: null,
    legacy: null,
    legacyDismissed: false,
    legacyRemoving: false,
    legacyResult: null,
  };
}

/** Язык по умолчанию: первый поддерживаемый код из системы, иначе en. */
export function localeFromSystem(system: string): Locale {
  const base = system.toLowerCase().split(/[-_]/)[0];
  return (LOCALES as readonly string[]).includes(base) ? (base as Locale) : "en";
}

/**
 * Язык, на котором запустится игра после установки: язык интерфейса, если он
 * есть в пакете; иначе оригинал (`en`). Отдельного выбора нет — все переводы
 * уже внутри, смена — плашкой языка в правом нижнем углу игры (R-3).
 */
export function startLang(locale: Locale, langs: readonly string[]): string {
  if (locale !== "en" && langs.includes(locale)) return locale;
  return "en";
}

/** Статус после операции: не ждём повторного опроса, чтобы не мигать. */
function statusAfterInstall(status: StatusResult | null, result: InstallResult): StatusResult {
  return {
    installed: true,
    modDirExists: true,
    manifestFound: true,
    version: result.payloadVersion,
    lang: result.lang,
    files: result.files.length,
    installedAt: status?.installedAt ?? null,
    integrity: {
      state: "ok",
      checked: result.files.length,
      missing: 0,
      modified: 0,
      unlisted: status?.integrity.unlisted ?? 0,
    },
    problem: null,
  };
}

export function reduce(state: ManagerState, action: ManagerAction): ManagerState {
  switch (action.type) {
    case "setLocale":
      return { ...state, locale: action.locale };
    case "payload":
      return { ...state, payload: action.payload };
    case "refreshStart":
      return { ...state, detecting: true, folderError: null, folderMissing: [] };
    case "refreshDone":
      return {
        ...state,
        detecting: false,
        detectTried: true,
        game: action.game,
        status: action.status,
      };
    case "probeDone":
      return {
        ...state,
        detecting: false,
        game: action.game,
        status: action.status,
        folderError: null,
        folderMissing: [],
      };
    case "probeFailed":
      return {
        ...state,
        detecting: false,
        folderError: action.code,
        folderMissing: action.missing,
      };
    case "opStart":
      // Окно не меняется: прогресс рисуется на месте кнопки.
      return {
        ...state,
        busy: true,
        error: null,
        op: action.op,
        progress: null,
        payloadProgress: null,
        result: null,
        verify: null,
        shortcut: null,
        shortcutError: null,
      };
    case "progress":
      // Первый файл установки = пакет распакован: показываем файлы, не «unpacking».
      return { ...state, progress: action.progress, payloadProgress: null };
    case "payloadProgress":
      return { ...state, payloadProgress: action.progress };
    case "opDone":
      return {
        ...state,
        busy: false,
        progress: null,
        payloadProgress: null,
        op: action.op,
        result: action.result,
        status: statusAfterInstall(state.status, action.result),
        verify: null,
      };
    case "uninstallStart":
      return { ...state, busy: true, error: null };
    case "uninstallDone":
      return {
        ...state,
        busy: false,
        uninstall: action.result,
        status: state.status
          ? {
              ...state.status,
              installed: false,
              manifestFound: false,
              modDirExists: false,
              version: null,
              lang: null,
              files: 0,
              integrity: {
                state: "unknown",
                checked: 0,
                missing: 0,
                modified: 0,
                unlisted: 0,
              },
              problem: null,
            }
          : null,
        game: state.game ? { ...state.game, modInstalled: false, installedLang: null } : null,
      };
    case "verifyStart":
      return { ...state, busy: true, error: null, verify: null };
    case "verifyDone":
      return { ...state, busy: false, verify: action.result };
    case "shortcutStart":
      return { ...state, shortcut: null, shortcutError: null };
    case "shortcutDone":
      return { ...state, shortcut: action.path, shortcutError: null };
    case "shortcutFail":
      return { ...state, shortcut: null, shortcutError: action.code };
    case "managerCopy":
      return { ...state, managerCopy: action.copy };
    case "legacy":
      return { ...state, legacy: action.legacy };
    case "legacyDismiss":
      return { ...state, legacyDismissed: true };
    case "legacyRemoveStart":
      return { ...state, legacyRemoving: true, legacyResult: null };
    case "legacyRemoveDone":
      return {
        ...state,
        legacyRemoving: false,
        legacyResult: action.result,
        // Успешное удаление убирает предложение; ошибки оставляем с напоминанием.
        legacy:
          action.result.failed.length === 0 && state.legacy
            ? { ...state.legacy, present: false }
            : state.legacy,
        legacyDismissed: action.result.failed.length === 0 ? state.legacyDismissed : true,
      };
    case "fail":
      return {
        ...state,
        busy: false,
        detecting: false,
        error: action.code,
        payloadProgress: null,
      };
    case "clearError":
      return { ...state, error: null, folderError: null, folderMissing: [] };
    default:
      return state;
  }
}

/** Можно ли начинать установку/обновление. */
export function canApply(state: ManagerState): boolean {
  return Boolean(state.game?.path) && Boolean(state.payload?.exists) && !state.busy;
}

/** Установлен ли мод (по статусу). */
export function isInstalled(state: ManagerState): boolean {
  return Boolean(state.status?.installed);
}

/** Есть ли что обновлять: версия пакета отличается от установленной. */
export function updateAvailable(state: Pick<ManagerState, "status" | "payload">): boolean {
  const installed = state.status;
  const payload = state.payload;
  if (!installed?.installed || !payload?.exists || !installed.version) return false;
  return installed.version !== payload.version;
}

/** Процент выполнения (0..100); без данных — 0. */
export function installPercent(progress: InstallProgress | null): number {
  if (!progress || progress.total <= 0) return 0;
  const ratio = Math.min(1, Math.max(0, progress.done / progress.total));
  return Math.round(ratio * 100);
}
