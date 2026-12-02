import { useState } from "react";

import { installPercent, updateAvailable } from "@/core/flow";
import type {
  InstallProgress,
  InstallResult,
  ModOperation,
  PayloadStatus,
  StatusResult,
  VerifyResult,
} from "@/core/types";
import type { Locale } from "@/i18n";
import { LOCALE_LABELS, t } from "@/i18n";
import { cx } from "@/ui/cx";
import { Button, Disclosure, Note, Panel, ProgressBar } from "@/ui/primitives";
import { FolderIcon, PlayIcon } from "@/ui/icons";
import { GameTile } from "@/components/GameTile";
import { LanguageList } from "@/components/LanguageList";
import { DetailsPanel, type DetailRow } from "@/components/Info";
import { SecurityPanel, TrustStrip } from "@/components/Safety";
import { ErrorCard } from "@/components/ErrorCard";
import type { GameInfo } from "@/core/types";

import { styles } from "./GameCard.styles";

export const ROOT = "GameCard";

/**
 * Единственный экран менеджера (решение владельца 2026-12-02): установка,
 * обновление, прогресс, результат, проверка и удаление — здесь же, без
 * переходов. Кнопок две: главная (установить → обновить → играть) и «Удалить».
 */
export function GameCard(props: {
  locale: Locale;
  game: GameInfo;
  status: StatusResult | null;
  payload: PayloadStatus | null;
  busy: boolean;
  op: ModOperation | null;
  progress: InstallProgress | null;
  verify: VerifyResult | null;
  result: InstallResult | null;
  langs: Locale[];
  installLang: string;
  error: string | null;
  diagnostics: string;
  onInstall: () => void;
  onUpdate: () => void;
  onPlay: () => void;
  onUninstall: () => void;
  onVerify: () => void;
  onOpenFolder: () => void;
  onOpenSource: () => void;
  onReport: () => void;
}) {
  const tr = (key: Parameters<typeof t>[1], vars?: Record<string, string | number>) =>
    t(props.locale, key, vars);
  const [confirm, setConfirm] = useState(false);
  const installed = Boolean(props.status?.installed);
  const hasUpdate = updateAvailable({ status: props.status, payload: props.payload });
  const unknownVersion = Boolean(installed && props.payload?.exists && !props.status?.version);
  const version = props.status?.version ?? null;
  const lang = props.status?.lang ?? (installed ? null : props.installLang);
  const langName = lang ? (LOCALE_LABELS[lang as Locale] ?? lang) : "";
  const percent = installPercent(props.progress);
  const needUpdate = installed && (hasUpdate || unknownVersion);
  const updateVersion = props.payload?.version ?? null;

  const primaryLabel = props.busy
    ? props.op === "update"
      ? tr("actionUpdating", { percent })
      : tr("actionInstalling", { percent })
    : !installed
      ? tr("actionInstallWithLang", { lang: LOCALE_LABELS[props.installLang as Locale] })
      : needUpdate && updateVersion
        ? tr("actionUpdateTo", { version: updateVersion })
        : tr("actionPlay");

  const primaryDisabled = props.busy || (!installed && !props.payload?.exists);
  const primaryAction = !installed ? props.onInstall : needUpdate ? props.onUpdate : props.onPlay;

  const integrityBad =
    Boolean(props.status) &&
    props.status!.integrity.state !== "ok" &&
    props.status!.integrity.state !== "unknown";

  const details: DetailRow[] = [
    { label: tr("gameFolder"), value: props.game.path },
    { label: tr("rowVersion"), value: version },
    { label: tr("rowLang"), value: langName || null },
    { label: tr("rowFiles"), value: props.status?.files ?? null },
    { label: tr("steamBuild"), value: props.game.buildId },
    { label: tr("detailsPackage"), value: props.payload?.version ?? null },
  ];

  return (
    <Panel testId={ROOT}>
      <div className={cx(styles.summary)}>
        {installed && lang ? (
          <img className={cx(styles.flag)} src={`/flags/${lang}.svg`} alt="" aria-hidden />
        ) : null}
        <h2 className={cx(styles.title)}>Third Crisis: Neon Nights</h2>
        {installed && langName ? (
          <span className={cx(styles.muted)}>
            {version ? tr("installedLine", { version }) : tr("unknownVersionLine")}
          </span>
        ) : null}
      </div>

      <div className={cx(styles.pathRow)}>
        <span className={cx(styles.path)} title={props.game.path}>
          {props.game.path}
        </span>
        <button
          type="button"
          className={cx(styles.link)}
          onClick={props.onOpenFolder}
          disabled={props.busy}
          data-testid={`${ROOT}--folder-link`}
        >
          <FolderIcon size={14} />
          <span>{tr("actionOpenFolder")}</span>
        </button>
      </div>

      {props.error ? (
        <ErrorCard
          locale={props.locale}
          error={props.error}
          title={tr("opFailedTitle")}
          diagnostics={props.diagnostics}
          onRetry={primaryAction}
          onReport={props.onReport}
        />
      ) : null}

      {props.busy ? (
        <div className={cx(styles.progress)} data-testid={`${ROOT}--progress`}>
          <ProgressBar value={percent} />
          <div className={cx(styles.progressLine)}>
            <span className={cx(styles.muted)}>
              {props.progress
                ? tr("progressFile", {
                    done: props.progress.done,
                    total: props.progress.total,
                    path: props.progress.path.split(/[\\/]/).pop() ?? "",
                  })
                : primaryLabel}
            </span>
            <span className={cx(styles.muted)}>{percent}%</span>
          </div>
        </div>
      ) : null}

      {!props.busy && props.result ? (
        <Note tone="ok">{tr("opDoneLine", { copied: props.result.copied })}</Note>
      ) : null}

      {confirm && !props.busy ? (
        <div className={cx(styles.confirm)} data-testid={`${ROOT}--confirm`}>
          <p className={cx(styles.lead)}>{tr("uninstallBody")}</p>
          <div className={cx(styles.actionsStart)}>
            <Button
              variant="danger"
              onClick={() => {
                setConfirm(false);
                props.onUninstall();
              }}
              testId={`${ROOT}--confirm-yes`}
            >
              {tr("uninstallConfirm")}
            </Button>
            <Button
              variant="ghost"
              onClick={() => setConfirm(false)}
              testId={`${ROOT}--confirm-no`}
            >
              {tr("uninstallCancel")}
            </Button>
          </div>
        </div>
      ) : (
        <div className={cx(styles.actions)}>
          <Button
            variant="primary"
            icon={!installed || needUpdate ? undefined : <PlayIcon size={15} />}
            disabled={primaryDisabled}
            title={primaryDisabled ? tr("whyNoPackage") : undefined}
            onClick={primaryAction}
            testId={`${ROOT}--primary`}
          >
            {primaryLabel}
          </Button>
          <Button
            variant="danger"
            disabled={!installed || props.busy}
            onClick={() => setConfirm(true)}
            testId={`${ROOT}--uninstall`}
          >
            {tr("actionUninstall")}
          </Button>
        </div>
      )}

      {!installed && props.payload?.exists ? (
        <>
          <p className={cx(styles.lead)}>
            {tr("installWhatHappens", {
              lang: langName || tr("englishOriginal"),
            })}
          </p>
          <p className={cx(styles.muted)}>
            {tr("startLangAuto", { lang: langName || tr("englishOriginal") })}
          </p>
        </>
      ) : null}

      <h3 className={cx(styles.section)}>{tr("langPickLabel")}</h3>
      <LanguageList codes={props.langs} />
      <p className={cx(styles.muted)}>{tr("langsIncluded", { count: props.langs.length })}</p>

      {installed ? (
        <>
          {integrityBad ? (
            <p className={cx(styles.warn)}>
              {props.status!.integrity.state === "missing"
                ? tr("integrityMissing", { count: props.status!.integrity.missing })
                : props.status!.integrity.state === "modified"
                  ? tr("integrityModified", { count: props.status!.integrity.modified })
                  : tr("integrityBroken")}
            </p>
          ) : null}
          {props.verify ? (
            <Note tone={props.verify.ok ? "ok" : "warn"}>
              {props.verify.ok
                ? tr("verifyOk", { count: props.verify.checked })
                : tr("verifyMissing", {
                    count: props.verify.missing.length + props.verify.modified.length,
                  })}
            </Note>
          ) : null}
          <div className={cx(styles.verifyRow)}>
            <p className={cx(styles.muted)} data-testid={`${ROOT}--hint`}>
              {tr("inGameHint")}
            </p>
            <button
              type="button"
              className={cx(styles.link)}
              onClick={props.onVerify}
              disabled={props.busy}
              data-testid={`${ROOT}--verify`}
            >
              {tr("actionVerify")}
            </button>
          </div>
          <Disclosure summary={tr("inGameHintShow")} testId={`${ROOT}--tile`}>
            <GameTile locale={props.locale} />
          </Disclosure>
        </>
      ) : null}

      <TrustStrip locale={props.locale} onOpen={props.onOpenSource} />
      <SecurityPanel locale={props.locale} />
      <DetailsPanel locale={props.locale} rows={details} />
    </Panel>
  );
}
