/**
 * Контракт с Rust-бэкендом (`installer-ui/core` + `src-tauri`).
 * Поля — camelCase: serde переименовывает в snake_case на стороне Rust.
 */

export interface GameInfo {
  path: string;
  library: string;
  buildId: string | null;
  modInstalled: boolean;
  installedLang: string | null;
}

export interface GameCheck {
  dir: string | null;
  ok: boolean;
  missing: string[];
}

export interface ProbeResult {
  check: GameCheck;
  game: GameInfo | null;
}

export interface ManifestFile {
  path: string;
  size: number;
  sha256: string;
}

export interface InstallResult {
  lang: string;
  payloadVersion: string | null;
  files: ManifestFile[];
  /** Файлов реально записано (новые или изменённые). */
  copied: number;
  /** Файлов уже совпадало по sha256 — не перезаписывались. */
  skipped: number;
  bytes: number;
  manifestPath: string;
  removedStale: string[];
}

export type IntegrityState = "ok" | "missing" | "modified" | "broken" | "unknown";

export interface StatusIntegrity {
  state: IntegrityState;
  checked: number;
  missing: number;
  modified: number;
  unlisted: number;
}

export interface StatusResult {
  installed: boolean;
  modDirExists: boolean;
  manifestFound: boolean;
  version: string | null;
  lang: string | null;
  files: number;
  installedAt: string | null;
  integrity: StatusIntegrity;
  problem: string | null;
}

export interface UninstallResult {
  deleted: string[];
  kept: string[];
  removedDirs: string[];
  manifestDeleted: boolean;
}

export interface VerifyMismatch {
  path: string;
  expected: string;
  actual: string | null;
}

export interface VerifyResult {
  installed: boolean;
  ok: boolean;
  checked: number;
  lang: string | null;
  missing: string[];
  modified: VerifyMismatch[];
  invalid: string[];
  unlisted: string[];
}

export interface InstallProgress {
  done: number;
  total: number;
  path: string;
}

export interface PayloadStatus {
  dir: string;
  exists: boolean;
  version: string | null;
  langs: string[];
  /** Пакет можно скачать с GitHub Releases (иначе — только офлайн-папка). */
  canDownload: boolean;
}

/** Прогресс скачивания/распаковки пакета (`payload-progress`). */
export interface PayloadProgress {
  phase: "download" | "extract";
  downloaded: number;
  total: number | null;
  path: string;
}

/** Копия менеджера в профиле (для ярлыка; BUG-0055). */
export interface ManagerCopyStatus {
  path: string;
  /** Копия только что создана/обновлена. */
  copied: boolean;
  /** Копия уже была и совпадает по sha256. */
  upToDate: boolean;
  /** Ошибка копирования; UI предупреждает «не удаляйте exe». */
  error: string | null;
}

/** Старый NSIS-менеджер (BUG-0056): каталог + uninstaller. */
export interface LegacyManagerStatus {
  present: boolean;
  dir: string;
  uninstaller: string | null;
}

/** Итог удаления старого менеджера. */
export interface LegacyRemoveResult {
  removed: string[];
  failed: string[];
  uninstallerStarted: boolean;
}

/** Операция, которая пишет файлы: свежая установка или обновление поверх. */
export type ModOperation = "install" | "update";

/** Транспорт: Tauri-команды или мок для dev/тестов. */
export interface InstallerPlatform {
  kind: "tauri" | "mock";
  systemLocale(): Promise<string>;
  detectGame(): Promise<GameInfo | null>;
  probeGame(path: string): Promise<ProbeResult>;
  chooseFolder(): Promise<string | null>;
  payloadStatus(): Promise<PayloadStatus>;
  /** Скачать и распаковать пакет, если его нет (прогресс — `onPayloadProgress`). */
  ensurePayload(): Promise<PayloadStatus>;
  statusMod(gameDir: string): Promise<StatusResult>;
  install(args: { gameDir: string; lang: string }): Promise<InstallResult>;
  updateMod(gameDir: string): Promise<InstallResult>;
  uninstall(gameDir: string): Promise<UninstallResult>;
  verify(gameDir: string): Promise<VerifyResult>;
  /** Запустить игру (Steam, фолбэк — exe из папки игры). */
  launchGame(gameDir: string): Promise<void>;
  /** Открыть папку игры в Проводнике. */
  openFolder(path: string): Promise<void>;
  /** Открыть внешнюю ссылку в браузере (только https-адреса проекта). */
  openExternal(url: string): Promise<void>;
  /** Подписка на прогресс установки/обновления; возвращает функцию отписки. */
  onProgress(callback: (progress: InstallProgress) => void): () => void;
  /** Подписка на скачивание/распаковку пакета. */
  onPayloadProgress(callback: (progress: PayloadProgress) => void): () => void;
  /** Скопировать exe в профиль при старте (ярлык ведёт на копию). */
  managerCopy(): Promise<ManagerCopyStatus>;
  /** Найти старый NSIS-менеджер; ничего не удаляет. */
  legacyManager(): Promise<LegacyManagerStatus>;
  /** Удалить старый NSIS-менеджер (uninstaller `/S` + остатки). */
  removeLegacyManager(): Promise<LegacyRemoveResult>;
  /** Путь уже существующего ярлыка на рабочем столе (`null` — нет). */
  shortcutStatus(): Promise<string | null>;
  /** Ярлык на рабочем столе на копию в профиле; возвращает путь к `.lnk`. */
  createShortcut(): Promise<string>;
}
