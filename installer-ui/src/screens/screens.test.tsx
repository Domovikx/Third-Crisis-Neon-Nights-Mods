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
  result: null,
  uninstall: null,
  verify: null,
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

  it("S6: удаление с сохранёнными настройками сообщает об этом", () => {
    const markup = html(
      <Status
        {...base}
        status={notInstalled}
        uninstall={{
          deleted: [],
          kept: ["mods/NeonTranslatorDX/user-config.json"],
          removedDirs: [],
          manifestDeleted: true,
        }}
      />,
    );
    expect(markup).toContain("Настройки сохранены");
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

  it("S6: нет пакета — плиты на месте и disabled, скачивание ссылкой", () => {
    const markup = html(
      <Status {...base} status={notInstalled} payload={{ ...payload, exists: false, langs: [] }} />,
    );
    expect(markup).toContain("Пакет установки не найден");
    // R-2.2/§4.11: главная плита на месте, но недоступна, причина в title.
    expect(markup).toMatch(/disabled[^>]*data-testid="GameCard--primary"/);
    expect(markup).toMatch(/disabled[^>]*data-testid="GameCard--uninstall"/);
    expect(markup).toContain('data-testid="GameCard--downloads"');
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
});
