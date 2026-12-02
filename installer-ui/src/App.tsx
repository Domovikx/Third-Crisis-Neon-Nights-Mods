import { useEffect } from "react";

import { t } from "@/i18n";
import { diagnosticsText } from "@/core/diagnostics";
import { LangSwitcher } from "@/components/LangSwitcher";
import { SupportLink } from "@/components/Safety";
import type { InstallerPlatform } from "@/core/types";
import { createPlatform } from "@/platform";
import { useManager } from "@/hooks/useManager";
import { Button, Note } from "@/ui/primitives";
import { cx } from "@/ui/cx";
import { Done } from "@/screens/Done";
import { Progress } from "@/screens/Progress";
import { Status } from "@/screens/Status";
import { Uninstall } from "@/screens/Uninstall";
import { Verify } from "@/screens/Verify";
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

  return (
    <div className={cx(styles.app)}>
      <header className={cx(styles.header)}>
        <div className={cx(styles.brand)}>
          <span className={cx(styles.brandTitle)}>{tr("appTitle")}</span>
          <span className={cx(styles.brandSub)}>{tr("appSubtitle")}</span>
        </div>
        <div className={cx(styles.headerRight)}>
          <span className={cx(styles.langLabel)}>{tr("langLabel")}</span>
          <LangSwitcher lang={state.locale} onChange={manager.setLocale} />
        </div>
      </header>

      <main className={cx(styles.main)}>
        {platform.kind === "mock" ? <Note tone="warn">{tr("mockBanner")}</Note> : null}

        {state.screen === "status" ? (
          <Status
            locale={state.locale}
            appVersion={APP_VERSION}
            game={state.game}
            status={state.status}
            payload={state.payload}
            detecting={state.detecting}
            translateLang={state.translateLang}
            busy={state.busy}
            error={state.error}
            diagnostics={diagnostics}
            folderError={state.folderError}
            folderMissing={state.folderMissing}
            onRefresh={manager.refresh}
            onChooseFolder={manager.chooseFolder}
            onInstall={manager.install}
            onUpdate={manager.update}
            onVerify={manager.verify}
            onUninstall={() => manager.navigate("uninstall")}
            onPlay={manager.launchGame}
            onOpenFolder={manager.openFolder}
            onSelectLang={manager.setTranslateLang}
            onOpenSource={open(SOURCE_URL)}
            onOpenReleases={open(RELEASES_URL)}
            onOpenSteam={open(STEAM_URL)}
            onReport={open(FEEDBACK_URL)}
          />
        ) : null}

        {state.screen === "progress" ? (
          <Progress
            locale={state.locale}
            op={state.op}
            lang={state.translateLang}
            progress={state.progress}
            error={state.error}
            diagnostics={diagnostics}
            onRetry={manager.retry}
            onBack={() => manager.navigate("status")}
            onReport={open(FEEDBACK_URL)}
          />
        ) : null}

        {state.screen === "done" ? (
          <Done
            locale={state.locale}
            op={state.op}
            result={state.result}
            onPlay={manager.launchGame}
            onOpenFolder={manager.openFolder}
            onBack={() => manager.navigate("status")}
          />
        ) : null}

        {state.screen === "uninstall" ? (
          <Uninstall
            locale={state.locale}
            game={state.game}
            busy={state.busy}
            result={state.uninstall}
            error={state.error}
            onConfirm={manager.uninstall}
            onCancel={() => manager.navigate("status")}
            onPlay={manager.launchGame}
            onBack={() => manager.navigate("status")}
          />
        ) : null}

        {state.screen === "verify" ? (
          <Verify
            locale={state.locale}
            result={state.verify}
            busy={state.busy}
            error={state.error}
            canUpdate={Boolean(state.payload?.exists)}
            onUpdate={manager.update}
            onPlay={manager.launchGame}
            onBack={() => manager.navigate("status")}
          />
        ) : null}
      </main>

      <footer className={cx(styles.footer)}>
        <div className={cx(styles.legal)}>
          <span>
            {tr("appTitle")} · v{APP_VERSION}
          </span>
          <span className={cx(styles.legalLine)} data-testid="App--legal">
            {tr("footerShort")}
          </span>
        </div>
        <div className={cx(styles.footerRight)}>
          <SupportLink locale={state.locale} onOpen={open(BOOSTY_URL)} />
          <Button variant="ghost" onClick={open(FEEDBACK_URL)} testId="App--feedback">
            {tr("feedbackReport")}
          </Button>
        </div>
      </footer>
    </div>
  );
}
