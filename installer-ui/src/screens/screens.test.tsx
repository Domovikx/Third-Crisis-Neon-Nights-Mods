import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type {
  GameInfo,
  InstallResult,
  PayloadStatus,
  StatusResult,
  VerifyResult,
} from "@/core/types";
import { Status } from "./Status";

const html = (element: ReactElement) => renderToStaticMarkup(element);
const noop = () => {};

const game: GameInfo = {
  path: "C:\\Games\\Third Crisis Neon Nights",
  library: "C:\\Program Files (x86)\\Steam",
  buildId: "9876543",
  modInstalled: false,
  installedLang: null,
};

const payload: PayloadStatus = {
  dir: "C:\\payload",
  exists: true,
  version: "2026.12.01",
  langs: ["de", "en", "ru"],
  canDownload: true,
};

const installed: StatusResult = {
  installed: true,
  modDirExists: true,
  manifestFound: true,
  version: "2026.11.25",
  lang: "ru",
  files: 14,
  installedAt: "2026-11-25T10:00:00.000Z",
  integrity: { state: "ok", checked: 14, missing: 0, modified: 0, unlisted: 0 },
  problem: null,
};

const notInstalled: StatusResult = {
  installed: false,
  modDirExists: false,
  manifestFound: false,
  version: null,
  lang: null,
  files: 0,
  installedAt: null,
  integrity: { state: "unknown", checked: 0, missing: 0, modified: 0, unlisted: 0 },
  problem: null,
};

const base = {
  locale: "ru" as const,
  appVersion: "2026.12.1",
  game,
  payload,
  detecting: false,
  busy: false,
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
  installLang: "ru",
  error: null,
  diagnostics: "app 2026.12.1",
  folderError: null,
  folderMissing: [] as string[],
  onRefresh: noop,
  onChooseFolder: noop,
  onInstall: noop,
  onUpdate: noop,
  onVerify: noop,
  onUninstall: noop,
  onRetry: noop,
  onPlay: noop,
  onOpenFolder: noop,
  onOpenSource: noop,
  onOpenReleases: noop,
  onOpenSteam: noop,
  onCreateShortcut: noop,
  onRemoveLegacy: noop,
  onDismissLegacy: noop,
  onReport: noop,
};

const installResult: InstallResult = {
  lang: "ru",
  payloadVersion: "2026.12.01",
  files: [],
  copied: 3,
  skipped: 11,
  bytes: 2048,
  manifestPath: "x",
  removedStale: [],
};

describe("Status — одно окно", () => {
  it("S2: одна главная кнопка «Установить» и «Удалить»", () => {
    const markup = html(<Status {...base} status={notInstalled} />);
    expect(markup).toContain("Установить перевод");
    expect(markup).toContain(">Установить<");
    expect(markup).not.toContain("Установить ·");
    expect(markup).toContain("Переводов внутри: 2");
    expect(markup).toContain('data-testid="GameCard--primary"');
    expect(markup).toContain('data-testid="GameCard--uninstall"');
    // «Проверить» и «Открыть папку» — ссылки, а не кнопки меню.
    expect(markup).not.toContain('data-testid="GameCard--verify"');
    expect(markup).toContain('data-testid="GameCard--folder-link"');
    expect(markup).toMatch(/disabled[^>]*data-testid="GameCard--uninstall"/);
  });

  it("S2: языки — статичный список без кнопок и галочек", () => {
    const markup = html(<Status {...base} status={notInstalled} />);
    expect(markup).toContain('data-testid="LanguageList"');
    expect(markup).toContain('data-testid="LanguageList--ru"');
    expect(markup).toContain("Переводов внутри: 2");
    expect(markup).toContain("Игра запустится на языке «Русский»");
    expect(markup).not.toContain("aria-checked");
  });

  it("S3: установлено и актуально — та же кнопка стала «Играть»", () => {
    const markup = html(<Status {...base} status={{ ...installed, version: payload.version }} />);
    expect(markup).toContain("Перевод установлен");
    expect(markup).toContain(">Играть<");
    expect(markup).not.toContain("Обновить до");
    expect(markup).toContain('data-testid="GameCard--verify"');
    expect(markup).not.toContain("Доступно обновление");
    expect(markup).not.toContain("Целостность: ok");
    expect(markup).toContain("плашку языка");
  });

  it("BUG-0060: после удаления — текст об удалении и кнопка установки", () => {
    const markup = html(
      <Status
        {...base}
        status={notInstalled}
        uninstall={{
          deleted: ["dwmapi.dll", "mods/NeonTranslatorDX/NeonTranslatorDX.dll"],
          kept: [],
          removedDirs: ["mods/NeonTranslatorDX", "mods"],
          manifestDeleted: true,
        }}
      />,
    );
    expect(markup).toContain('data-testid="GameCard--removed-note"');
    expect(markup).toContain("Перевод удалён");
    expect(markup).toContain("Игра и сохранения не тронуты");
    expect(markup).toContain('data-testid="GameCard--primary"');
    expect(markup).toContain(">Установить<");
    expect(markup).not.toContain("Настройки сохранены");
    expect(markup).not.toContain("user-config.json");
  });

  it("BUG-0060: «никогда не ставили» — игра на месте, установка займёт минуту", () => {
    const markup = html(<Status {...base} status={notInstalled} />);
    expect(markup).toContain('data-testid="GameCard--not-installed-note"');
    expect(markup).toContain("Перевод не установлен");
    expect(markup).toContain("Игра на месте");
  });

  it("S4: есть обновление — та же кнопка стала «Обновить до»", () => {
    const markup = html(<Status {...base} status={installed} />);
    expect(markup).toContain("Обновить до 2026.12.01");
    expect(markup).not.toContain(">Играть<");
  });

  it("S5: версия неизвестна — info и обновление как выход", () => {
    const markup = html(<Status {...base} status={{ ...installed, version: null }} />);
    expect(markup).toContain("Версия неизвестна");
    expect(markup).toContain("Обновить до 2026.12.01");
  });

  it("прогресс — в том же окне, кнопка показывает проценты", () => {
    const markup = html(
      <Status
        {...base}
        status={notInstalled}
        busy={true}
        op="install"
        progress={{ done: 3, total: 10, path: "mods/NeonTranslatorDX/patch_ru.dat" }}
      />,
    );
    expect(markup).toContain("Устанавливаю… 30%");
    expect(markup).toContain('data-testid="GameCard--progress"');
    expect(markup).toContain("patch_ru.dat");
  });

  it("результат установки — строкой на том же экране", () => {
    const markup = html(
      <Status {...base} status={installed} op="install" result={installResult} />,
    );
    expect(markup).toContain("Готово: записано файлов — 3.");
  });

  it("проверка: результат там же", () => {
    const verify: VerifyResult = {
      installed: true,
      ok: true,
      checked: 14,
      lang: "ru",
      missing: [],
      modified: [],
      invalid: [],
      unlisted: [],
    };
    const markup = html(<Status {...base} status={installed} verify={verify} />);
    expect(markup).toContain("Установка цела: все 14 файлов на месте.");
  });

  it("S1: игра не найдена — папка, Steam и инструкция", () => {
    const markup = html(
      <Status
        {...base}
        game={null}
        status={null}
        folderError="game-invalid"
        folderMissing={["Third Crisis Neon Nights.exe"]}
      />,
    );
    expect(markup).toContain("Игра не найдена");
    expect(markup).toContain('data-testid="NotFoundCard--choose"');
    expect(markup).toContain('data-testid="NotFoundCard--steam"');
    expect(markup).toContain("Как найти папку");
    expect(markup).not.toContain("GameCard");
  });

  it("S0: первый кадр — «ищем игру», а не «не найдена»", () => {
    const markup = html(<Status {...base} game={null} status={null} detecting={true} />);
    expect(markup).toContain("Ищем игру");
    expect(markup).not.toContain("Игра не найдена");
    expect(markup).not.toContain("NotFoundCard");
  });

  it("S6: нет пакета и скачать неоткуда — плиты disabled, ссылка на загрузку", () => {
    const markup = html(
      <Status
        {...base}
        status={notInstalled}
        payload={{ ...payload, exists: false, langs: [], canDownload: false }}
      />,
    );
    expect(markup).toContain("Пакет установки не найден");
    // R-2.2/§4.11: главная плита на месте, но недоступна, причина в title.
    expect(markup).toMatch(/disabled[^>]*data-testid="GameCard--primary"/);
    expect(markup).toMatch(/disabled[^>]*data-testid="GameCard--uninstall"/);
    expect(markup).toContain('data-testid="GameCard--downloads"');
  });

  it("S6b: пакета нет, но он скачивается — «Скачать пакет и установить»", () => {
    const markup = html(
      <Status {...base} status={notInstalled} payload={{ ...payload, exists: false, langs: [] }} />,
    );
    expect(markup).toContain("Скачать пакет и установить");
    expect(markup).toContain('data-testid="GameCard--package-note"');
    expect(markup).not.toMatch(/disabled[^>]*data-testid="GameCard--primary"/);
    expect(markup).not.toContain('data-testid="GameCard--downloads"');
  });

  it("прогресс скачивания пакета — МБ и проценты", () => {
    const markup = html(
      <Status
        {...base}
        status={notInstalled}
        busy={true}
        op="install"
        payload={{ ...payload, exists: false, langs: [] }}
        payloadProgress={{
          phase: "download",
          downloaded: 2_500_000,
          total: 5_000_000,
          path: "NeonTranslatorDX-Full-v2026.12.06.7z",
        }}
      />,
    );
    expect(markup).toContain("Скачиваю пакет… 2.4 из 4.8 МБ (50%)");
    expect(markup).toContain('data-testid="GameCard--package-progress"');
  });

  it("BUG-0059: кнопка ярлыка — в блоке действий, подпись про мод-менеджер", () => {
    const markup = html(<Status {...base} status={installed} />);
    const actions = markup.slice(
      markup.indexOf('data-testid="GameCard--actions"'),
      markup.indexOf('data-testid="GameCard--aside"'),
    );
    expect(actions).toContain('data-testid="GameCard--primary"');
    expect(actions).toContain('data-testid="GameCard--uninstall"');
    expect(actions).toContain('data-testid="GameCard--shortcut"');
    expect(markup).toContain("Создать ярлык мод-менеджера на рабочем столе");
    expect(markup).not.toContain('data-testid="GameCard--shortcut-block"');
  });

  it("BUG-0059: ярлык создан — состояние вместо кнопки, без дубля", () => {
    const markup = html(
      <Status
        {...base}
        status={installed}
        shortcut="C:\\Users\\demo\\Desktop\\NeonTranslatorDX Manager.lnk"
      />,
    );
    expect(markup).toContain('data-testid="GameCard--shortcut"');
    expect(markup).toContain("Ярлык на рабочем столе создан.");
    expect(markup).not.toContain("Создать ярлык мод-менеджера на рабочем столе");
  });

  it("S7: ошибка — причина, лечение, диагностика", () => {
    const markup = html(<Status {...base} status={installed} error="io: отказ доступа" />);
    expect(markup).toContain("Установка прервана");
    expect(markup).toContain("Закройте Third Crisis");
    expect(markup).toContain('data-testid="ErrorCard--copy"');
    expect(markup).toContain(">Повторить<");
  });

  it("en: локализует окно", () => {
    const markup = html(<Status {...base} locale="en" status={installed} />);
    expect(markup).toContain("Translation installed");
    expect(markup).toContain("Update to 2026.12.01");
  });

  it("BUG-0055: копия менеджера — одна строка, без модалки", () => {
    const markup = html(
      <Status
        {...base}
        status={notInstalled}
        managerCopy={{
          path: "C:\\Users\\demo\\AppData\\Local\\NeonTranslatorDX\\NeonTranslatorDX Manager.exe",
          copied: true,
          upToDate: false,
          error: null,
        }}
      />,
    );
    expect(markup).toContain('data-testid="Status--manager-copy"');
    expect(markup).toContain("Менеджер сохранён в");
    expect(markup).toContain("Manager.exe");
  });

  it("BUG-0055: копирование не удалось — предупреждение не удалять exe", () => {
    const markup = html(
      <Status
        {...base}
        status={notInstalled}
        managerCopy={{
          path: "C:\\Users\\demo\\AppData\\Local\\NeonTranslatorDX\\NeonTranslatorDX Manager.exe",
          copied: false,
          upToDate: false,
          error: "access denied",
        }}
      />,
    );
    expect(markup).toContain('data-testid="Status--manager-copy-failed"');
    expect(markup).toContain("Не удаляйте exe");
  });

  it("BUG-0062: копия менеджера — совет снять MotW-предупреждение", () => {
    const markup = html(
      <Status
        {...base}
        status={notInstalled}
        managerCopy={{
          path: "C:\\Users\\demo\\AppData\\Local\\NeonTranslatorDX\\NeonTranslatorDX Manager.exe",
          copied: true,
          upToDate: false,
          error: null,
        }}
      />,
    );
    expect(markup).toContain('data-testid="Status--manager-copy-prompt"');
    expect(markup).toContain("Всегда спрашивать");
    expect(markup).toContain("с ярлыка");
  });

  it("BUG-0064: рядом с удалением — настройки уходят вместе с модом", () => {
    const markup = html(<Status {...base} status={installed} />);
    expect(markup).toContain('data-testid="GameCard--uninstall-note"');
    expect(markup).toContain("Настройки менеджера хранятся вместе с модом");
  });

  it("BUG-0056: старый менеджер — предложение удалить и напоминание про F9", () => {
    const markup = html(
      <Status
        {...base}
        status={notInstalled}
        legacy={{
          present: true,
          dir: "C:\\Users\\demo\\AppData\\Local\\NeonTranslatorDX Manager",
          uninstaller: "C:\\Users\\demo\\AppData\\Local\\NeonTranslatorDX Manager\\uninstall.exe",
        }}
      />,
    );
    expect(markup).toContain('data-testid="Status--legacy"');
    expect(markup).toContain("Удалить старый менеджер");
    expect(markup).toContain("F9");

    const dismissed = html(
      <Status
        {...base}
        status={notInstalled}
        legacy={{
          present: true,
          dir: "C:\\Users\\demo\\AppData\\Local\\NeonTranslatorDX Manager",
          uninstaller: null,
        }}
        legacyDismissed={true}
      />,
    );
    expect(dismissed).toContain('data-testid="Status--legacy-reminder"');
    expect(dismissed).toContain("F9");
  });

  it("BUG-0058: во время скачивания кнопка «Скачиваю… N%», заметка скрыта", () => {
    const markup = html(
      <Status
        {...base}
        status={notInstalled}
        busy={true}
        op="install"
        payload={{ ...payload, exists: false, langs: [] }}
        payloadProgress={{
          phase: "download",
          downloaded: 2_500_000,
          total: 5_000_000,
          path: "NeonTranslatorDX-Full-v2026.12.06.7z",
        }}
      />,
    );
    expect(markup).toContain("Скачиваю… 50%");
    expect(markup).not.toContain("Устанавливаю… 0%");
    expect(markup).not.toContain('data-testid="GameCard--package-note"');
  });

  it("BUG-0058: на распаковке кнопка «Устанавливаю…» без процентов", () => {
    const markup = html(
      <Status
        {...base}
        status={notInstalled}
        busy={true}
        op="install"
        payload={{ ...payload, exists: false, langs: [] }}
        payloadProgress={{
          phase: "extract",
          downloaded: 5_000_000,
          total: 5_000_000,
          path: "NeonTranslatorDX-Full-v2026.12.06.7z",
        }}
      />,
    );
    expect(markup).toContain("Устанавливаю…");
    expect(markup).not.toContain("Устанавливаю… 0%");
  });

  it("BUG-0058: исчезнувший пакет — понятный текст без сырого пути", () => {
    const markup = html(
      <Status
        {...base}
        status={installed}
        error="payload-missing: C:\\Users\\demo\\AppData\\Local\\NeonTranslatorDX\\payload"
      />,
    );
    expect(markup).toContain("Пакет не найден");
    expect(markup).not.toContain("payload-missing:");
    expect(markup).toContain('data-testid="ErrorCard--retry"');
  });
});
