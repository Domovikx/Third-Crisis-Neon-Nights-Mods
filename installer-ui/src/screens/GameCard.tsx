import { useRef, useState } from "react";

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
import { Button, Note, Panel, ProgressBar } from "@/ui/primitives";
import { ExternalIcon, FolderIcon } from "@/ui/icons";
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
  onRetry: () => void;
  onVerify: () => void;
  onOpenReleases: () => void;
  onOpenFolder: () => void;
  onOpenSource: () => void;
  onReport: () => void;
}) {
  const tr = (key: Parameters<typeof t>[1], vars?: Record<string, string | number>) =>
    t(props.locale, key, vars);
  const [confirm, setConfirm] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const uninstallRef = useRef<HTMLButtonElement>(null);
  const setFocusBack = () => uninstallRef.current?.focus();
  const installed = Boolean(props.status?.installed);
  const hasUpdate = updateAvailable({ status: props.status, payload: props.payload });
  const unknownVersion = Boolean(installed && props.payload?.exists && !props.status?.version);
  const version = props.status?.version ?? null;
  const lang = props.status?.lang ?? (installed ? null : props.installLang);
  const langName = lang ? (LOCALE_LABELS[lang as Locale] ?? lang) : "";
  const percent = installPercent(props.progress);
  const needUpdate = installed && (hasUpdate || unknownVersion);
  const updateVersion = props.payload?.version ?? null;

  const primaryLabel = props.error
    ? tr("retry")
    : props.busy
      ? props.op === "update"
        ? tr("actionUpdating", { percent })
        : tr("actionInstalling", { percent })
      : !installed
        ? tr("actionInstall")
        : needUpdate && updateVersion
          ? tr("actionUpdateTo", { version: updateVersion })
          : tr("actionPlay");

  const primaryDisabled = props.busy || (!installed && !props.payload?.exists);
  const primaryAction = props.error
    ? props.onRetry
    : !installed
      ? props.onInstall
      : needUpdate
        ? props.onUpdate
        : props.onPlay;

  const integrityBad =
    Boolean(props.status) &&
    props.status!.integrity.state !== "ok" &&
    props.status!.integrity.state !== "unknown";

  const details: DetailRow[] = [
    { label: tr("gameFolder"), value: props.game.path },
    { label: tr("rowVersion"), value: version },
    { label: tr("rowFiles"), value: installed && props.status?.files ? props.status.files : null },
    { label: tr("steamBuild"), value: props.game.buildId },
    { label: tr("detailsPackage"), value: props.payload?.version ?? null },
  ];

  return (
    <div className={cx(styles.layout)} data-testid={ROOT}>
      <Panel testId={`${ROOT}--main`}>
        <div className={cx(styles.summary)}>
          <h2 className={cx(styles.title)}>Third Crisis: Neon Nights</h2>
          {installed && langName ? (
            <span className={cx(styles.muted)}>
              {langName} · {version ? tr("installedLine", { version }) : tr("unknownVersionLine")}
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

        {!props.payload?.exists ? (
          <button
            type="button"
            className={cx(styles.link)}
            onClick={props.onOpenReleases}
            data-testid={`${ROOT}--downloads`}
          >
            <span>{tr("actionOpenDownloads")}</span>
            <ExternalIcon size={12} />
          </button>
        ) : null}

        {!installed && props.payload?.exists ? (
          <>
            <p className={cx(styles.lead)}>{tr("installWhatHappens")}</p>
            <p className={cx(styles.muted)}>
              {tr("startLangAuto", { lang: langName || tr("englishOriginal") })}
            </p>
          </>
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
          <div
            className={cx(styles.confirm)}
            data-testid={`${ROOT}--confirm`}
            role="alertdialog"
            aria-labelledby={`${ROOT}-confirm-title`}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setConfirm(false);
                cancelRef.current?.focus();
              }
            }}
          >
            <p className={cx(styles.lead)} id={`${ROOT}-confirm-title`}>
              {tr("uninstallBody")}
            </p>
            <div className={cx(styles.actionsStart)}>
              <Button
                variant="primary"
                onClick={() => {
                  setConfirm(false);
                  setFocusBack();
                }}
                testId={`${ROOT}--confirm-no`}
                buttonRef={cancelRef}
              >
                {tr("uninstallCancel")}
              </Button>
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
            </div>
          </div>
        ) : (
          <div className={cx(styles.actions)}>
            <Button
              variant="primary"
              disabled={primaryDisabled}
              title={!props.payload?.exists ? tr("whyNoPackage") : undefined}
              onClick={primaryAction}
              testId={`${ROOT}--primary`}
            >
              {primaryLabel}
            </Button>
            <Button
              variant="danger"
              title={!installed ? tr("unavailableNotInstalled") : undefined}
              disabled={!installed || props.busy}
              onClick={() => {
                setConfirm(true);
                requestAnimationFrame(() => cancelRef.current?.focus());
              }}
              buttonRef={uninstallRef}
              testId={`${ROOT}--uninstall`}
            >
              {tr("actionUninstall")}
            </Button>
          </div>
        )}

        {!installed ? (
          <p className={cx(styles.muted)} data-testid={`${ROOT}--uninstall-reason`}>
            {tr("unavailableNotInstalled")}
          </p>
        ) : null}

        <TrustStrip locale={props.locale} onOpen={props.onOpenSource} />

        {props.payload?.exists ? (
          <>
            <h3 className={cx(styles.section)}>{tr("langPickLabel")}</h3>
            <LanguageList codes={props.langs} />
            <p className={cx(styles.muted)}>{tr("langsIncluded", { count: props.langs.length })}</p>
          </>
        ) : null}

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
            <p className={cx(styles.muted)} data-testid={`${ROOT}--hint`}>
              {tr("inGameHint")}
            </p>
            <div data-testid={`${ROOT}--tile`}>
              <GameTile locale={props.locale} />
            </div>
          </>
        ) : null}
      </Panel>
      <Panel testId={`${ROOT}--aside`}>
        <SecurityPanel locale={props.locale} />
        <DetailsPanel
          locale={props.locale}
          rows={details}
          action={
            installed ? (
              <button
                type="button"
                className={cx(styles.link)}
                onClick={props.onVerify}
                disabled={props.busy}
                data-testid={`${ROOT}--verify`}
              >
                {tr("actionVerify")}
              </button>
            ) : null
          }
          result={
            props.verify ? (
              <Note tone={props.verify.ok ? "ok" : "warn"}>
                {props.verify.ok
                  ? tr("verifyOk", { count: props.verify.checked })
                  : tr("verifyMissing", {
                      count: props.verify.missing.length + props.verify.modified.length,
                    })}
              </Note>
            ) : null
          }
        />
      </Panel>
    </div>
  );
}
