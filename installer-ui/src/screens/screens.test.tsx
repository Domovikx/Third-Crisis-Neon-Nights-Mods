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
import { Done } from "./Done";
import { Progress } from "./Progress";
import { Status } from "./Status";
import { Uninstall } from "./Uninstall";
import { Verify } from "./Verify";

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

const statusBase = {
  locale: "ru" as const,
  appVersion: "2026.12.1",
  game,
  payload,
  detecting: false,
  translateLang: "ru" as const,
  folderError: null,
  folderMissing: [] as string[],
  busy: false,
  error: null,
  diagnostics: "app 2026.12.1",
  onRefresh: noop,
  onChooseFolder: noop,
  onInstall: noop,
  onUpdate: noop,
  onVerify: noop,
  onUninstall: noop,
  onPlay: noop,
  onOpenFolder: noop,
  onSelectLang: noop,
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
  removedStale: ["mods/NeonTranslatorDX/patch_it.dat"],
};

describe("Status", () => {
  it("S2: все действия видны, недоступные disabled с причиной", () => {
    const markup = html(<Status {...statusBase} status={notInstalled} />);
    expect(markup).toContain("Установить перевод");
    expect(markup).toContain("Установить · Русский");
    expect(markup).toContain("Игра начнётся на языке");
    expect(markup).toContain("Переводов внутри: 2");
    expect(markup).toContain('data-testid="Actions--install"');
    // Ничего не спрятано: проверка, удаление, игра и папка на месте.
    expect(markup).toContain('data-testid="Actions--verify"');
    expect(markup).toContain('data-testid="Actions--uninstall"');
    expect(markup).toContain('data-testid="Actions--play"');
    expect(markup).toContain('data-testid="Actions--folder"');
    expect(markup).toMatch(/disabled[^>]*data-testid="Actions--verify"/);
    expect(markup).toContain("Недоступно: перевод ещё не установлен");
  });

  it("S2: язык не выбран — кнопки нет, есть подсказка", () => {
    const markup = html(<Status {...statusBase} status={notInstalled} translateLang={null} />);
    expect(markup).toContain("Выберите язык выше, чтобы продолжить");
    expect(markup).not.toContain('data-testid="InstallCard--install"');
  });

  it("S3: установлено и актуально — primary «Играть», целостность не шумит", () => {
    const markup = html(
      <Status {...statusBase} status={{ ...installed, version: payload.version }} />,
    );
    expect(markup).toContain("Перевод установлен");
    expect(markup).toContain('data-testid="Actions--play"');
    expect(markup).toContain('data-testid="Actions--folder"');
    expect(markup).toContain('data-testid="Actions--update"');
    expect(markup).toContain('data-testid="Actions--uninstall"');
    expect(markup).not.toContain("Доступно обновление");
    expect(markup).not.toContain("Целостность: ok");
    expect(markup).toContain("F9");
    expect(markup).not.toContain("Сменить язык");
  });

  it("S4: есть обновление — primary «Обновить до», secondary «Играть»", () => {
    const markup = html(<Status {...statusBase} status={installed} />);
    expect(markup).toContain("Доступно обновление: 2026.11.25 → 2026.12.01");
    expect(markup).toContain("Обновить до 2026.12.01");
    expect(markup).toContain('data-testid="Actions--play"');
    expect(markup).toContain('data-testid="UpdateBanner--whats-new"');
  });

  it("S5: версия неизвестна — info, не warn; обновление как выход", () => {
    const markup = html(<Status {...statusBase} status={{ ...installed, version: null }} />);
    expect(markup).toContain("Версия неизвестна");
    expect(markup).toContain("Обновите, чтобы менеджер взял установку под контроль");
    expect(markup).toContain("Обновить до 2026.12.01");
  });

  it("целостность не ok — предупреждение по факту", () => {
    const markup = html(
      <Status
        {...statusBase}
        status={{
          ...installed,
          version: payload.version,
          integrity: { ...installed.integrity, state: "missing", missing: 2 },
        }}
      />,
    );
    expect(markup).toContain("не хватает файлов: 2");
  });

  it("S1: игра не найдена — папка, Steam и инструкция", () => {
    const markup = html(
      <Status
        {...statusBase}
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
    expect(markup).toContain("не хватает Third Crisis Neon Nights.exe");
  });

  it("S0: первый кадр — «ищем игру», а не «не найдена»", () => {
    const markup = html(<Status {...statusBase} game={null} status={null} detecting={true} />);
    expect(markup).toContain("Ищем игру");
    expect(markup).not.toContain("Игра не найдена");
    expect(markup).not.toContain("NotFoundCard");
  });

  it("S6: нет пакета — установки нет, есть страница загрузки", () => {
    const markup = html(
      <Status
        {...statusBase}
        status={notInstalled}
        payload={{ ...payload, exists: false, langs: [] }}
      />,
    );
    expect(markup).toContain("Пакет установки не найден");
    expect(markup).toContain('data-testid="Status--downloads"');
    expect(markup).not.toContain('data-testid="InstallCard--install"');
  });

  it("S7: ошибка — причина, лечение, диагностика", () => {
    const markup = html(<Status {...statusBase} status={installed} error="io: отказ доступа" />);
    expect(markup).toContain("Установка прервана");
    expect(markup).toContain("Закройте Third Crisis");
    expect(markup).toContain('data-testid="ErrorCard--copy"');
    expect(markup).toContain('data-testid="ErrorCard--retry"');
  });

  it("en: локализует статус", () => {
    const markup = html(
      <Status {...statusBase} locale="en" status={installed} translateLang={null} />,
    );
    expect(markup).toContain("Translation installed");
    expect(markup).toContain("Update available");
    expect(markup).toContain("Update to 2026.12.01");
  });
});

describe("Progress", () => {
  it("установка: заголовок с языком, процент, имя файла без пути", () => {
    const markup = html(
      <Progress
        locale="ru"
        op="install"
        lang="de"
        progress={{ done: 3, total: 10, path: "mods/NeonTranslatorDX/patch_ru.dat" }}
        error={null}
        diagnostics="x"
        onRetry={noop}
        onBack={noop}
        onReport={noop}
      />,
    );
    expect(markup).toContain("Установка перевода: Deutsch");
    expect(markup).toContain("30%");
    expect(markup).toContain("3 из 10");
    expect(markup).toContain("patch_ru.dat");
    expect(markup).not.toContain("mods/NeonTranslatorDX/patch_ru.dat");
    expect(markup).toContain("Это займёт несколько секунд");
  });

  it("ошибка: карточка с лечением вместо полосы прогресса", () => {
    const markup = html(
      <Progress
        locale="ru"
        op="update"
        lang={null}
        progress={null}
        error="manifest-missing: нет манифеста"
        diagnostics="x"
        onRetry={noop}
        onBack={noop}
        onReport={noop}
      />,
    );
    expect(markup).toContain("Обновление перевода");
    expect(markup).toContain("Установка прервана");
    expect(markup).toContain('data-testid="ErrorCard--retry"');
    expect(markup).toContain('data-testid="Progress--back"');
  });
});

describe("Done", () => {
  it("обновление: эстафета «Играть», язык и сводка", () => {
    const markup = html(
      <Done
        locale="ru"
        op="update"
        result={installResult}
        onPlay={noop}
        onOpenFolder={noop}
        onBack={noop}
      />,
    );
    expect(markup).toContain("Перевод обновлён");
    expect(markup).toContain("Игра теперь на языке: Русский");
    expect(markup).toContain('data-testid="Done--play"');
    expect(markup).toContain('data-testid="Done--folder"');
    expect(markup).toContain("Записано файлов");
    expect(markup).toContain("2026.12.01");
  });

  it("установка: скетч панели F9 на месте", () => {
    const markup = html(
      <Done
        locale="en"
        op="install"
        result={installResult}
        onPlay={noop}
        onOpenFolder={noop}
        onBack={noop}
      />,
    );
    expect(markup).toContain("Translation installed");
    expect(markup).toContain("Files written");
    expect(markup).toContain('data-testid="GameTile"');
    expect(markup).toContain("F9");
  });
});

describe("Verify", () => {
  const ok: VerifyResult = {
    installed: true,
    ok: true,
    checked: 14,
    lang: "ru",
    missing: [],
    modified: [],
    invalid: [],
    unlisted: [],
  };

  it("целостность в порядке — ведёт в игру", () => {
    const markup = html(
      <Verify
        locale="ru"
        result={ok}
        busy={false}
        error={null}
        canUpdate={true}
        onUpdate={noop}
        onPlay={noop}
        onBack={noop}
      />,
    );
    expect(markup).toContain("Установка цела: все 14 файлов на месте.");
    expect(markup).toContain('data-testid="Verify--play"');
  });

  it("не установлен", () => {
    const markup = html(
      <Verify
        locale="ru"
        result={{ ...ok, installed: false, ok: false, checked: 0, lang: null }}
        busy={false}
        error={null}
        canUpdate={true}
        onUpdate={noop}
        onPlay={noop}
        onBack={noop}
      />,
    );
    expect(markup).toContain("Мод не установлен.");
  });

  it("расхождение — предлагает обновление, файлы под раскрывашкой", () => {
    const markup = html(
      <Verify
        locale="en"
        result={{
          ...ok,
          ok: false,
          missing: ["mods/NeonTranslatorDX/patch_ru.dat"],
          modified: [
            { path: "mods/NeonTranslatorDX/NeonTranslatorDX.dll", expected: "a", actual: "b" },
          ],
          unlisted: ["mods/NeonTranslatorDX/extra.bin"],
        }}
        busy={false}
        error={null}
        canUpdate={true}
        onUpdate={noop}
        onPlay={noop}
        onBack={noop}
      />,
    );
    expect(markup).toContain("Missing files: 1");
    expect(markup).toContain('data-testid="Verify--update"');
    expect(markup).toContain("Show files");
  });
});

describe("Uninstall", () => {
  it("подтверждение без чекбокса, с «Оставить»", () => {
    const markup = html(
      <Uninstall
        locale="ru"
        game={game}
        busy={false}
        result={null}
        error={null}
        onConfirm={noop}
        onCancel={noop}
        onPlay={noop}
        onBack={noop}
      />,
    );
    expect(markup).toContain("Удалить перевод");
    expect(markup).toContain("Игра вернётся к английскому");
    expect(markup).toContain("Оставить");
    expect(markup).toContain('data-testid="Uninstall--confirm"');
    expect(markup).not.toContain("манифест");
  });

  it("результат — «Играть» в оригинале", () => {
    const markup = html(
      <Uninstall
        locale="ru"
        game={game}
        busy={false}
        result={{ deleted: ["a", "b"], kept: ["c"], removedDirs: ["mods"], manifestDeleted: true }}
        error={null}
        onConfirm={noop}
        onCancel={noop}
        onPlay={noop}
        onBack={noop}
      />,
    );
    expect(markup).toContain("Перевод удалён");
    expect(markup).toContain("Игра снова на английском");
    expect(markup).toContain("Удалено файлов: 2");
    expect(markup).toContain('data-testid="Uninstall--play"');
  });
});
