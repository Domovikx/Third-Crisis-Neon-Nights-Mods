import type { Locale } from "@/i18n";
import { translateLangs, t, type MessageKey } from "@/i18n";
import type { GameInfo, PayloadStatus, StatusResult } from "@/core/types";
import { updateAvailable } from "@/core/flow";
import { cx } from "@/ui/cx";
import { Button, Panel, Skeleton } from "@/ui/primitives";
import { UpdateBanner } from "@/components/Info";
import { ErrorCard } from "@/components/ErrorCard";
import { LicensePanel } from "@/components/License";

import { InstallCard } from "./status/InstallCard";
import { InstalledCard } from "./status/InstalledCard";
import { NotFoundCard } from "./status/NotFoundCard";
import { styles } from "./status/cards.styles";

export const ROOT = "Status";

export function Status(props: {
  locale: Locale;
  appVersion: string;
  game: GameInfo | null;
  status: StatusResult | null;
  payload: PayloadStatus | null;
  detecting: boolean;
  translateLang: Locale | null;
  busy: boolean;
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
  onPlay: () => void;
  onOpenFolder: () => void;
  onSelectLang: (lang: Locale) => void;
  onOpenSource: () => void;
  onOpenReleases: () => void;
  onOpenSteam: () => void;
  onReport: () => void;
}) {
  const { locale, game, status, payload } = props;
  const tr = (key: MessageKey, vars?: Record<string, string | number>) => t(locale, key, vars);
  const installed = Boolean(status?.installed);
  const hasUpdate = updateAvailable({ status, payload });
  const unknownVersion = Boolean(installed && payload?.exists && !status?.version);
  const payloadMissing = Boolean(payload && !payload.exists);
  const langs = translateLangs(payload?.langs ?? []);
  // Сохранённый выбор мог остаться от прошлого пакета: чип не нажат — кнопки нет.
  const selectedLang =
    props.translateLang && langs.includes(props.translateLang) ? props.translateLang : null;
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
        <h1 className={cx(styles.title)}>{title}</h1>
        <Button
          variant="ghost"
          onClick={props.onRefresh}
          disabled={props.busy || props.detecting}
          testId={`${ROOT}--refresh`}
        >
          {tr("refresh")}
        </Button>
      </div>

      {props.error ? (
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
          onInstall={props.onInstall}
          onVerify={props.onVerify}
          onUninstall={props.onUninstall}
          onPlay={props.onPlay}
          onOpenFolder={props.onOpenFolder}
        />
      ) : null}

      {payloadMissing && game && !installed ? (
        <Panel testId={`${ROOT}--payload-missing`}>
          <h2 className={cx(styles.langTitle)}>{tr("payloadMissingTitle")}</h2>
          <p className={cx(styles.muted)}>{tr("payloadMissing")}</p>
          <div className={cx(styles.actions)}>
            <Button variant="primary" onClick={props.onOpenReleases} testId={`${ROOT}--downloads`}>
              {tr("actionOpenDownloads")}
            </Button>
          </div>
        </Panel>
      ) : null}

      {game && !showSkeleton && !installed && payload?.exists ? (
        <InstallCard
          locale={locale}
          game={game}
          payload={payload}
          langs={langs}
          selected={selectedLang}
          busy={props.busy}
          onSelect={props.onSelectLang}
          onInstall={props.onInstall}
          onPlay={props.onPlay}
          onOpenFolder={props.onOpenFolder}
          onVerify={props.onVerify}
          onUninstall={props.onUninstall}
          onOpenSource={props.onOpenSource}
        />
      ) : null}

      {game && !showSkeleton && installed ? (
        <>
          {hasUpdate && payload ? (
            <UpdateBanner
              locale={locale}
              from={status?.version ?? null}
              to={payload.version}
              onWhatsNew={props.onOpenReleases}
            />
          ) : null}
          <InstalledCard
            locale={locale}
            game={game}
            status={status as StatusResult}
            payload={payload?.exists ? payload : null}
            langs={langs.length ? langs : translateLangs([status?.lang ?? ""])}
            busy={props.busy}
            hasUpdate={hasUpdate}
            unknownVersion={unknownVersion}
            onUpdate={props.onUpdate}
            onPlay={props.onPlay}
            onOpenFolder={props.onOpenFolder}
            onVerify={props.onVerify}
            onUninstall={props.onUninstall}
            onOpenSource={props.onOpenSource}
          />
        </>
      ) : null}

      {!showSkeleton ? <LicensePanel locale={locale} /> : null}
    </div>
  );
}
