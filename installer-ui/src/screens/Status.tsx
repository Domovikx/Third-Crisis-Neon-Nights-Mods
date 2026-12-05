import { cx } from "@/ui/cx";
import type {
  InstallProgress,
  InstallResult,
  ModOperation,
  PayloadProgress,
  PayloadStatus,
  StatusResult,
  UninstallResult,
  VerifyResult,
} from "@/core/types";
import type { GameInfo } from "@/core/types";
import type { Locale } from "@/i18n";
import { translateLangs, t, type MessageKey } from "@/i18n";
import { Button, Panel, Skeleton } from "@/ui/primitives";
import { RefreshIcon } from "@/ui/icons";
import { ErrorCard } from "@/components/ErrorCard";
import { LicensePanel } from "@/components/License";

import { GameCard } from "./GameCard";
import { NotFoundCard } from "./status/NotFoundCard";
import { styles } from "./status/cards.styles";

export const ROOT = "Status";

/**
 * Одно окно менеджера: установка, прогress, проверка и удаление происходят
 * здесь же (R-2/R-3, решение владельца 2026-12-02). Никаких переходов экранов.
 */
export function Status(props: {
  locale: Locale;
  appVersion: string;
  game: GameInfo | null;
  status: StatusResult | null;
  payload: PayloadStatus | null;
  detecting: boolean;
  busy: boolean;
  op: ModOperation | null;
  progress: InstallProgress | null;
  payloadProgress: PayloadProgress | null;
  result: InstallResult | null;
  uninstall: UninstallResult | null;
  verify: VerifyResult | null;
  shortcut: string | null;
  shortcutError: string | null;
  installLang: string;
  error: string | null;
  diagnostics: string;
  folderError: string | null;
  folderMissing: string[];
  onRefresh: () => void;
  onChooseFolder: () => void;
  onInstall: () => void;
  onUpdate: () => void;
  onVerify: () => void;
  onUninstall: () => void;
  onRetry: () => void;
  onPlay: () => void;
  onOpenFolder: () => void;
  onOpenSource: () => void;
  onOpenReleases: () => void;
  onOpenSteam: () => void;
  onCreateShortcut: () => void;
  onReport: () => void;
}) {
  const { locale, game, status, payload } = props;
  const tr = (key: MessageKey, vars?: Record<string, string | number>) => t(locale, key, vars);
  const installed = Boolean(status?.installed);
  const payloadMissing = Boolean(payload && !payload.exists);
  const payloadUnavailable = payloadMissing && payload?.canDownload === false;
  const langs = translateLangs(payload?.langs ?? []);
  const showSkeleton = props.detecting && !game;

  const title = showSkeleton
    ? tr("statusSearching")
    : !game
      ? tr("gameNotFound")
      : installed
        ? tr("installedTitle")
        : payloadUnavailable
          ? tr("payloadMissingTitle")
          : tr("installTitle");

  return (
    <div className={cx(styles.stack)} data-testid={ROOT}>
      <div className={cx(styles.headRow)}>
        <h1 className={cx(styles.title, styles.titleMark)}>{title}</h1>
        <Button
          variant="ghost"
          icon={<RefreshIcon size={12} />}
          onClick={props.onRefresh}
          disabled={props.busy || props.detecting}
          testId={`${ROOT}--refresh`}
        >
          {tr("refresh")}
        </Button>
      </div>

      {props.error && !game ? (
        <ErrorCard
          locale={locale}
          error={props.error}
          title={tr("opFailedTitle")}
          diagnostics={props.diagnostics}
          onRetry={props.onRefresh}
          onReport={props.onReport}
        />
      ) : null}

      {showSkeleton ? (
        <Panel testId={`${ROOT}--searching`}>
          <Skeleton />
        </Panel>
      ) : null}

      {!props.detecting && !game ? (
        <NotFoundCard
          locale={locale}
          busy={props.busy}
          folderError={props.folderError}
          folderMissing={props.folderMissing}
          payloadMissing={payloadUnavailable}
          onChooseFolder={props.onChooseFolder}
          onOpenSteam={props.onOpenSteam}
        />
      ) : null}

      {game && !showSkeleton ? (
        <GameCard
          locale={locale}
          game={game}
          status={status}
          payload={payload}
          busy={props.busy}
          op={props.op}
          progress={props.progress}
          payloadProgress={props.payloadProgress}
          result={props.result}
          uninstall={props.uninstall}
          verify={props.verify}
          langs={langs.length ? langs : translateLangs([status?.lang ?? ""])}
          installLang={props.installLang}
          error={props.error}
          diagnostics={props.diagnostics}
          onInstall={props.onInstall}
          onUpdate={props.onUpdate}
          onPlay={props.onPlay}
          onUninstall={props.onUninstall}
          onRetry={props.onRetry}
          onVerify={props.onVerify}
          onOpenFolder={props.onOpenFolder}
          onOpenSource={props.onOpenSource}
          onOpenReleases={props.onOpenReleases}
          shortcut={props.shortcut}
          shortcutError={props.shortcutError}
          onCreateShortcut={props.onCreateShortcut}
          onReport={props.onReport}
        />
      ) : null}

      {!showSkeleton ? <LicensePanel locale={locale} /> : null}
    </div>
  );
}
