import type { Locale } from "@/i18n";
import { LOCALE_LABELS, t } from "@/i18n";
import type { GameInfo, PayloadStatus, StatusResult } from "@/core/types";
import { cx } from "@/ui/cx";
import { Disclosure, Note, Panel } from "@/ui/primitives";
import { PlayIcon } from "@/ui/icons";
import { Actions } from "@/components/Actions";
import { DetailsPanel, type DetailRow } from "@/components/Info";
import { GameTile } from "@/components/GameTile";
import { LanguageGrid } from "@/components/LanguageGrid";
import { SecurityPanel, TrustStrip } from "@/components/Safety";

import { styles } from "./cards.styles";

export const ROOT = "InstalledCard";

/**
 * S3/S4/S5: перевод стоит. Все действия видны всегда (R-2); язык не
 * переключается из менеджера — все переводы уже внутри, смена в игре по F9.
 */
export function InstalledCard(props: {
  locale: Locale;
  game: GameInfo;
  status: StatusResult;
  payload: PayloadStatus | null;
  langs: Locale[];
  busy: boolean;
  hasUpdate: boolean;
  unknownVersion: boolean;
  onUpdate: () => void;
  onPlay: () => void;
  onOpenFolder: () => void;
  onVerify: () => void;
  onUninstall: () => void;
  onOpenSource: () => void;
}) {
  const tr = (key: Parameters<typeof t>[1], vars?: Record<string, string | number>) =>
    t(props.locale, key, vars);
  const installedLang = props.status.lang as Locale | null;
  const langName = installedLang ? (LOCALE_LABELS[installedLang] ?? installedLang) : "";
  const version = props.status.version;
  const primaryUpdate = props.hasUpdate || props.unknownVersion;
  const updateVersion = props.payload?.version ?? null;

  const integrityBad =
    props.status.integrity.state !== "ok" && props.status.integrity.state !== "unknown";

  const details: DetailRow[] = [
    { label: tr("gameFolder"), value: props.game.path },
    { label: tr("rowVersion"), value: props.status.version },
    { label: tr("rowLang"), value: langName || null },
    { label: tr("rowFiles"), value: props.status.files },
    { label: tr("steamBuild"), value: props.game.buildId },
    { label: tr("detailsPackage"), value: updateVersion },
  ];

  return (
    <Panel testId={ROOT}>
      <div className={cx(styles.summary)}>
        {installedLang ? (
          <img className={cx(styles.flag)} src={`/flags/${installedLang}.svg`} alt="" aria-hidden />
        ) : null}
        <h2 className={cx(styles.langTitle)}>{langName || tr("installedTitle")}</h2>
        {version ? (
          <span className={cx(styles.muted)}>{tr("installedLine", { version })}</span>
        ) : null}
      </div>
      <p className={cx(styles.path)} title={props.game.path}>
        {props.game.path}
      </p>

      {props.unknownVersion && !props.hasUpdate ? (
        <Note tone="info" title={tr("unknownVersionLine")}>
          {tr("unknownVersionHint")}
        </Note>
      ) : null}

      {integrityBad ? (
        <Note tone="warn">
          {props.status.integrity.state === "missing"
            ? tr("integrityMissing", { count: props.status.integrity.missing })
            : props.status.integrity.state === "modified"
              ? tr("integrityModified", { count: props.status.integrity.modified })
              : tr("integrityBroken")}
        </Note>
      ) : null}

      <Actions
        locale={props.locale}
        items={[
          {
            id: "play",
            label: tr("actionPlay"),
            variant: primaryUpdate ? "default" : "primary",
            icon: <PlayIcon size={15} />,
            disabled: props.busy,
            reason: tr("whyBusy"),
            onClick: props.onPlay,
          },
          {
            id: "update",
            label:
              primaryUpdate && updateVersion
                ? tr("actionUpdateTo", { version: updateVersion })
                : tr("actionUpdate"),
            variant: primaryUpdate ? "primary" : "default",
            disabled: !updateVersion || props.busy || !primaryUpdate,
            reason: !updateVersion
              ? tr("whyNoPackage")
              : props.busy
                ? tr("whyBusy")
                : tr("whyLatest"),
            onClick: props.onUpdate,
          },
          {
            id: "verify",
            label: tr("actionVerify"),
            disabled: props.busy,
            reason: tr("whyBusy"),
            onClick: props.onVerify,
          },
          {
            id: "folder",
            label: tr("actionOpenFolder"),
            disabled: props.busy,
            reason: tr("whyBusy"),
            onClick: props.onOpenFolder,
          },
          {
            id: "uninstall",
            label: tr("actionUninstall"),
            variant: "danger",
            disabled: props.busy,
            reason: tr("whyBusy"),
            onClick: props.onUninstall,
          },
        ]}
      />

      <h3 className={cx(styles.langTitle)}>{tr("langPickLabel")}</h3>
      <LanguageGrid codes={props.langs} value={installedLang} onChange={() => {}} readOnly />
      <p className={cx(styles.muted)}>{tr("langsIncluded", { count: props.langs.length })}</p>
      <p className={cx(styles.hint)} data-testid={`${ROOT}--hint`}>
        {tr("inGameHint")}
      </p>
      <Disclosure summary={tr("inGameHintShow")} testId={`${ROOT}--tile`}>
        <GameTile locale={props.locale} lang={installedLang} />
      </Disclosure>

      <TrustStrip locale={props.locale} onOpen={props.onOpenSource} />
      <SecurityPanel locale={props.locale} />
      <DetailsPanel locale={props.locale} rows={details} />
    </Panel>
  );
}
