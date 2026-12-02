import { cx } from "@/ui/cx";
import type {
  InstallProgress,
  InstallResult,
  ModOperation,
  PayloadStatus,
  StatusResult,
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
  result: InstallResult | null;
  verify: VerifyResult | null;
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
  onReport: () => void;
}) {
  const { locale, game, status, payload } = props;
  const tr = (key: MessageKey, vars?: Record<string, string | number>) => t(locale, key, vars);
  const installed = Boolean(status?.installed);
  const payloadMissing = Boolean(payload && !payload.exists);
  const langs = translateLangs(payload?.langs ?? []);
  const showSkeleton = props.detecting && !game;

  const title = showSkeleton
    ? tr("statusSearching")
    : !game
      ? tr("gameNotFound")
      : installed
        ? tr("installedTitle")
        : payloadMissing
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
          payloadMissing={payloadMissing}
          onChooseFolder={props.onChooseFolder}
          onOpenSteam={props.onOpenSteam}
        />
      ) : null}

      {game && !showSkeleton && payloadMissing && !installed ? (
        <Panel testId={`${ROOT}--payload-missing`}>
          <h2 className={cx(styles.langTitle)}>{tr("payloadMissingTitle")}</h2>
          <p className={cx(styles.muted)}>{tr("payloadMissing")}</p>
          <div className={cx(styles.actionsStart)}>
            <Button variant="primary" onClick={props.onOpenReleases} testId={`${ROOT}--downloads`}>
              {tr("actionOpenDownloads")}
            </Button>
          </div>
        </Panel>
      ) : null}

      {game && !showSkeleton && (installed || payload?.exists) ? (
        <GameCard
          locale={locale}
          game={game}
          status={status}
          payload={payload?.exists ? payload : null}
          busy={props.busy}
          op={props.op}
          progress={props.progress}
          result={props.result}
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
          onReport={props.onReport}
        />
      ) : null}

      {!showSkeleton ? <LicensePanel locale={locale} /> : null}
    </div>
  );
}
