/**
 * Мок-транспорт: смотреть интерфейс в браузере (`npm run dev`) и тестировать
 * экраны без сборки exe. Это НЕ вторая реализация менеджера — только ответы
 * с правдоподобными данными.
 */
import type {
  GameInfo,
  InstallerPlatform,
  InstallProgress,
  PayloadProgress,
  PayloadStatus,
  StatusResult,
} from "@/core/types";

export const MOCK_GAME_PATH = "C:\\Games\\Third Crisis Neon Nights";
export const MOCK_VERSION = "2026.11.29";

const SAMPLE_FILES = [
  "dwmapi.dll",
  "mods/NeonTranslatorDX/NeonTranslatorDX.dll",
  "mods/NeonTranslatorDX/fonts/RobotoCondensed-Regular.ttf",
  "mods/NeonTranslatorDX/fonts/NotoSansSC.ttf",
  "mods/NeonTranslatorDX/patch_ru.dat",
  "mods/NeonTranslatorDX/patch_de.dat",
  "mods/NeonTranslatorDX/active_lang.txt",
];

export interface MockOptions {
  /** Найти игру сразу (по умолчанию да). */
  found?: boolean;
  payloadExists?: boolean;
  /** Мод «уже стоит» при старте (для демонстрации экрана статуса). */
  installed?: boolean;
  /** Версия установленного мода (по умолчанию dev-версия пакета). */
  installedVersion?: string | null;
  /** Показать предложение удалить старый NSIS-менеджер. */
  legacy?: boolean;
  /** Копия в профиле: показать строку «менеджер сохранён». */
  copied?: boolean;
  /** Ярлык уже существует: показать состояние «ярлык создан». */
  shortcut?: boolean;
}

export function createMockPlatform(options: MockOptions = {}): InstallerPlatform {
  const found = options.found ?? true;
  let installed = options.installed ?? false;
  let installedLang: string | null = installed ? "ru" : null;
  let installedVersion: string | null = installed
    ? options.installedVersion === undefined
      ? MOCK_VERSION
      : options.installedVersion
    : null;
  let progressListeners: Array<(progress: InstallProgress) => void> = [];
  let payloadListeners: Array<(progress: PayloadProgress) => void> = [];

  const payload: PayloadStatus = {
    dir: "C:\\Users\\demo\\AppData\\Local\\NeonTranslatorDX\\payload-2026.12.06",
    exists: options.payloadExists ?? true,
    version: MOCK_VERSION,
    langs: ["de", "en", "fr", "it", "ko", "ru", "zh"],
    canDownload: true,
  };

  const game = (): GameInfo => ({
    path: MOCK_GAME_PATH,
    library: "C:\\Program Files (x86)\\Steam",
    buildId: "9876543",
    modInstalled: installed,
    installedLang,
  });

  const status = (): StatusResult => ({
    installed,
    modDirExists: installed,
    manifestFound: installed,
    version: installedVersion,
    lang: installedLang,
    files: installed ? SAMPLE_FILES.length : 0,
    installedAt: installed ? "2026-11-25T10:00:00.000Z" : null,
    integrity: {
      state: installed ? "ok" : "unknown",
      checked: installed ? SAMPLE_FILES.length : 0,
      missing: 0,
      modified: 0,
      unlisted: 0,
    },
    problem: null,
  });

  const emit = (progress: InstallProgress) => {
    for (const listener of progressListeners) listener(progress);
  };

  const emitPayload = (progress: PayloadProgress) => {
    for (const listener of payloadListeners) listener(progress);
  };

  const simulate = async (copied: number) => {
    for (let i = 0; i < SAMPLE_FILES.length; i++) {
      emit({ done: i + 1, total: SAMPLE_FILES.length, path: SAMPLE_FILES[i] });
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    return {
      lang: installedLang ?? "ru",
      payloadVersion: payload.version,
      files: SAMPLE_FILES.map((path, index) => ({
        path,
        size: 1024 * (index + 1),
        sha256: "mock",
      })),
      copied,
      skipped: SAMPLE_FILES.length - copied,
      bytes: copied * 2048,
      manifestPath: `${MOCK_GAME_PATH}\\mods\\NeonTranslatorDX\\install-manifest.json`,
      removedStale: [],
    };
  };

  return {
    kind: "mock",
    // Язык для проверки длинных строк: `?lang=de` (браузерная локаль тут не в счёт).
    systemLocale: async () =>
      (typeof location !== "undefined" && new URLSearchParams(location.search).get("lang")) ||
      "ru-RU",
    detectGame: async () => (found ? game() : null),
    probeGame: async (path) => ({
      check: { dir: path, ok: true, missing: [] },
      game: { ...game(), path },
    }),
    chooseFolder: async () => MOCK_GAME_PATH,
    payloadStatus: async () => payload,
    ensurePayload: async () => {
      if (payload.exists) return payload;
      const total = 5_100_000;
      for (let i = 1; i <= 10; i++) {
        emitPayload({
          phase: "download",
          downloaded: Math.round((total * i) / 10),
          total,
          path: "NeonTranslatorDX-Full-v2026.12.06.7z",
        });
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      emitPayload({
        phase: "extract",
        downloaded: total,
        total,
        path: "NeonTranslatorDX-Full-v2026.12.06.7z",
      });
      payload.exists = true;
      return payload;
    },
    statusMod: async () => status(),
    install: async ({ lang }) => {
      installed = true;
      installedLang = lang;
      installedVersion = payload.version;
      return simulate(SAMPLE_FILES.length);
    },
    updateMod: async () => {
      installed = true;
      installedLang = installedLang ?? "ru";
      installedVersion = payload.version;
      return simulate(2);
    },
    uninstall: async () => {
      installed = false;
      installedLang = null;
      installedVersion = null;
      return {
        deleted: SAMPLE_FILES,
        kept: [],
        removedDirs: ["mods/NeonTranslatorDX", "mods"],
        manifestDeleted: true,
      };
    },
    verify: async () => ({
      installed,
      ok: installed,
      checked: installed ? SAMPLE_FILES.length : 0,
      lang: installedLang,
      missing: [],
      modified: [],
      invalid: [],
      unlisted: [],
    }),
    openExternal: async (url) => {
      console.info("[mock] open", url);
    },
    launchGame: async (gameDir) => {
      console.info("[mock] launch", gameDir);
    },
    openFolder: async (path) => {
      console.info("[mock] folder", path);
    },
    onProgress: (callback) => {
      progressListeners.push(callback);
      return () => {
        progressListeners = progressListeners.filter((cb) => cb !== callback);
      };
    },
    onPayloadProgress: (callback) => {
      payloadListeners.push(callback);
      return () => {
        payloadListeners = payloadListeners.filter((cb) => cb !== callback);
      };
    },
    managerCopy: async () => ({
      path: "C:\\Users\\demo\\AppData\\Local\\NeonTranslatorDX\\NeonTranslatorDX Manager.exe",
      copied: options.copied ?? false,
      upToDate: !options.copied,
      error: null,
    }),
    legacyManager: async () => ({
      present: options.legacy ?? false,
      dir: "C:\\Users\\demo\\AppData\\Local\\NeonTranslatorDX Manager",
      uninstaller: options.legacy
        ? "C:\\Users\\demo\\AppData\\Local\\NeonTranslatorDX Manager\\uninstall.exe"
        : null,
    }),
    removeLegacyManager: async () => ({
      removed: ["C:\\Users\\demo\\AppData\\Local\\NeonTranslatorDX Manager"],
      failed: [],
      uninstallerStarted: true,
    }),
    shortcutStatus: async () =>
      options.shortcut ? "C:\\Users\\demo\\Desktop\\NeonTranslatorDX Manager.lnk" : null,
    createShortcut: async () => "C:\\Users\\demo\\Desktop\\NeonTranslatorDX Manager.lnk",
  };
}
