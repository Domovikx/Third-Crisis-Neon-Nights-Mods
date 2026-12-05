import { useEffect } from "react";

import { t } from "@/i18n";
import { diagnosticsText } from "@/core/diagnostics";
import { LangSwitcher } from "@/components/LangSwitcher";
import { Links } from "@/components/Links";
import type { InstallerPlatform } from "@/core/types";
import { createPlatform } from "@/platform";
import { useManager } from "@/hooks/useManager";
import { Button, Note } from "@/ui/primitives";
import { cx } from "@/ui/cx";
import { Status } from "@/screens/Status";
import pkg from "../package.json";
import { styles } from "./App.styles";

/** Версия приложения — из package.json (одна с tauri.conf.json). */
export const APP_VERSION = pkg.version;

/** Обратная связь: форма бага на GitHub (шаблон `.github/ISSUE_TEMPLATE/bug_report.yml`). */
export const FEEDBACK_URL =
  "https://github.com/Domovikx/Third-Crisis-Neon-Nights-Mods/issues/new?template=bug_report.yml";

/** Страница загрузки (релизы): оттуда берут и менеджер, и архив. */
export const RELEASES_URL = "https://github.com/Domovikx/Third-Crisis-Neon-Nights-Mods/releases";

/** Исходники — доказательство «не вирус» для осторожных. */
export const SOURCE_URL = "https://github.com/Domovikx/Third-Crisis-Neon-Nights-Mods";

export const STEAM_URL = "https://store.steampowered.com/app/3400350";
export const BOOSTY_URL = "https://boosty.to/domovikx";
export const PATREON_URL = "https://www.patreon.com/c/domovikx";
/** Руководство в Steam: вход в воронку (гайд → лендинг → скачивание). */
export const STEAM_GUIDE_URL = "https://steamcommunity.com/sharedfiles/filedetails/?id=3849962976";

const defaultPlatform = createPlatform();

export function App({ platform = defaultPlatform }: { platform?: InstallerPlatform }) {
  const manager = useManager(platform);
  const { state } = manager;
  const tr = (key: Parameters<typeof t>[1]) => t(state.locale, key);
  const open = (url: string) => () => void platform.openExternal(url);
  const diagnostics = diagnosticsText(state, APP_VERSION);

  useEffect(() => {
    document.documentElement.lang = state.locale;
  }, [state.locale]);

  // Тема окна Windows Follow the app: заголовок окна не должен быть светлым на
  // тёмном интерфейсе. В браузере (мок) вызов просто не срабатывает.
  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      void import("@tauri-apps/api/window")
        .then(({ getCurrentWindow }) =>
          getCurrentWindow().setTheme(query.matches ? "dark" : "light"),
        )
        .catch(() => undefined);
    };
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  return (
    <div className={cx(styles.app)}>
      <header className={cx(styles.header)}>
        <div className={cx(styles.inner)}>
          <div className={cx(styles.brand)}>
            <span className={cx(styles.wordmark)}>
              NeonTranslator<span className={cx(styles.wordmarkAccent)}>DX</span>
            </span>
            <span className={cx(styles.brandSub)}>{tr("appSubtitle")}</span>
          </div>
          <div className={cx(styles.headerRight)}>
            <span className={cx(styles.langLabel)}>{tr("langLabel")}</span>
            <LangSwitcher lang={state.locale} onChange={manager.setLocale} />
          </div>
        </div>
      </header>

      <main className={cx(styles.main)}>
        {platform.kind === "mock" ? <Note tone="warn">{tr("mockBanner")}</Note> : null}

        <Status
          locale={state.locale}
          appVersion={APP_VERSION}
          game={state.game}
          status={state.status}
          payload={state.payload}
          detecting={state.detecting}
          busy={state.busy}
          op={state.op}
          progress={state.progress}
          payloadProgress={state.payloadProgress}
          result={state.result}
          uninstall={state.uninstall}
          verify={state.verify}
          shortcut={state.shortcut}
          shortcutError={state.shortcutError}
          managerCopy={state.managerCopy}
          legacy={state.legacy}
          legacyDismissed={state.legacyDismissed}
          legacyRemoving={state.legacyRemoving}
          legacyResult={state.legacyResult}
          installLang={manager.installLang}
          error={state.error}
          diagnostics={diagnostics}
          folderError={state.folderError}
          folderMissing={state.folderMissing}
          onRefresh={manager.refresh}
          onChooseFolder={manager.chooseFolder}
          onInstall={manager.install}
          onUpdate={manager.update}
          onVerify={manager.verify}
          onUninstall={manager.uninstall}
          onRetry={manager.retry}
          onPlay={manager.launchGame}
          onOpenFolder={manager.openFolder}
          onOpenSource={open(SOURCE_URL)}
          onOpenReleases={open(RELEASES_URL)}
          onOpenSteam={open(STEAM_URL)}
          onCreateShortcut={manager.createShortcut}
          onRemoveLegacy={manager.removeLegacyManager}
          onDismissLegacy={manager.dismissLegacy}
          onReport={open(FEEDBACK_URL)}
        />
      </main>

      <footer className={cx(styles.footer)}>
        <div className={cx(styles.footerInner)}>
          <div className={cx(styles.footerRow)}>
            <div className={cx(styles.legal)}>
              <span>v{APP_VERSION}</span>
              <span className={cx(styles.legalLine)} data-testid="App--legal">
                {tr("footerShort")}
              </span>
            </div>
            <Button variant="ghost" onClick={open(FEEDBACK_URL)} testId="App--feedback">
              {tr("feedbackReport")}
            </Button>
          </div>
          <Links
            locale={state.locale}
            onBoosty={open(BOOSTY_URL)}
            onPatreon={open(PATREON_URL)}
            onGithub={open(SOURCE_URL)}
            steamGuideUrl={STEAM_GUIDE_URL}
            onSteamGuide={STEAM_GUIDE_URL ? open(STEAM_GUIDE_URL) : undefined}
          />
        </div>
      </footer>
    </div>
  );
}
