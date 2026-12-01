import { useState } from "react";

import type { Locale } from "@/i18n";
import { LOCALE_LABELS, t } from "@/i18n";
import type { GameInfo, PayloadStatus, StatusResult } from "@/core/types";
import { cx } from "@/ui/cx";
import { Button, Disclosure, Note, Panel } from "@/ui/primitives";
import { DetailsPanel, type DetailRow } from "@/components/Info";
import { GameTile } from "@/components/GameTile";
import { LanguageGrid } from "@/components/LanguageGrid";
import { SecurityPanel, TrustStrip } from "@/components/Safety";
import { OverflowMenu, type OverflowItem } from "@/components/OverflowMenu";
import { PlayIcon } from "@/ui/icons";

import { styles } from "./cards.styles";

export const ROOT = "InstalledCard";

/** S3/S4/S5: перевод стоит — играть, обновить, сменить язык или убрать. */
export function InstalledCard(props: {
  locale: Locale;
  game: GameInfo;
  status: StatusResult;
  payload: PayloadStatus | null;
  langs: Locale[];
  selected: Locale | null;
  busy: boolean;
  hasUpdate: boolean;
  unknownVersion: boolean;
  onSelectLang: (lang: Locale) => void;
  onInstall: () => void;
  onUpdate: () => void;
  onPlay: () => void;
  onOpenFolder: () => void;
  onVerify: () => void;
  onChooseFolder: () => void;
  onUninstall: () => void;
  onOpenSource: () => void;
}) {
  const tr = (key: Parameters<typeof t>[1], vars?: Record<string, string | number>) =>
    t(props.locale, key, vars);
  const [picker, setPicker] = useState(false);
  const [pending, setPending] = useState<Locale | null>(null);

  const installedLang = props.status.lang;
  const current = props.selected ?? (installedLang as Locale | null);
  const currentName = current ? (LOCALE_LABELS[current] ?? current) : "";
  const version = props.status.version;
  const primaryUpdate = props.hasUpdate || props.unknownVersion;

  const integrityBad =
    props.status.integrity.state !== "ok" && props.status.integrity.state !== "unknown";

  const details: DetailRow[] = [
    { label: tr("gameFolder"), value: props.game.path },
    { label: tr("rowVersion"), value: props.status.version },
    { label: tr("modLang"), value: currentName || null },
    { label: tr("rowFiles"), value: props.status.files },
    { label: tr("steamBuild"), value: props.game.buildId },
    { label: tr("detailsPackage"), value: props.payload?.version ?? null },
  ];

  const overflow: OverflowItem[] = [
    { id: "verify", label: tr("actionVerify"), onSelect: props.onVerify },
    {
      id: "change-lang",
      label: tr("actionChangeLang"),
      onSelect: () => {
        setPending(null);
        setPicker((value) => !value);
      },
    },
    { id: "choose", label: tr("chooseFolder"), onSelect: props.onChooseFolder },
    { id: "uninstall", label: tr("actionUninstall"), danger: true, onSelect: props.onUninstall },
  ];

  return (
    <Panel testId={ROOT}>
      <div className={cx(styles.summary)}>
        {current ? (
          <img className={cx(styles.flag)} src={`/flags/${current}.svg`} alt="" aria-hidden />
        ) : null}
        <h2 className={cx(styles.langTitle)}>{currentName || tr("installedTitle")}</h2>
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
        <Note
          tone="warn"
          action={
            props.payload?.exists && props.payload.version ? (
              <Button variant="ghost" onClick={props.onUpdate} testId={`${ROOT}--repair`}>
                {tr("actionUpdateTo", { version: props.payload.version })}
              </Button>
            ) : null
          }
        >
          {props.status.integrity.state === "missing"
            ? tr("integrityMissing", { count: props.status.integrity.missing })
            : props.status.integrity.state === "modified"
              ? tr("integrityModified", { count: props.status.integrity.modified })
              : tr("integrityBroken")}
        </Note>
      ) : null}

      <div className={cx(styles.actions)}>
        {primaryUpdate && props.payload?.version ? (
          <Button
            variant="primary"
            onClick={props.onUpdate}
            disabled={props.busy}
            testId={`${ROOT}--update`}
          >
            {tr("actionUpdateTo", { version: props.payload.version })}
          </Button>
        ) : (
          <Button
            variant="primary"
            onClick={props.onPlay}
            disabled={props.busy}
            icon={<PlayIcon size={15} />}
            testId={`${ROOT}--play`}
          >
            {tr("actionPlay")}
          </Button>
        )}
        {primaryUpdate ? (
          <Button
            onClick={props.onPlay}
            disabled={props.busy}
            icon={<PlayIcon size={15} />}
            testId={`${ROOT}--play-secondary`}
          >
            {tr("actionPlay")}
          </Button>
        ) : (
          <Button onClick={props.onOpenFolder} disabled={props.busy} testId={`${ROOT}--folder`}>
            {tr("actionOpenFolder")}
          </Button>
        )}
        <OverflowMenu items={overflow} label={tr("detailsTitle")} />
      </div>

      <p className={cx(styles.hint)} data-testid={`${ROOT}--hint`}>
        {tr("inGameHint")}
      </p>
      <Disclosure summary={tr("inGameHintShow")} testId={`${ROOT}--tile`}>
        <GameTile locale={props.locale} lang={current} />
      </Disclosure>

      {picker ? (
        <div className={cx(styles.picker)}>
          <h3 className={cx(styles.langTitle)}>{tr("langPickLabel")}</h3>
          <LanguageGrid
            codes={props.langs}
            value={current}
            onChange={(code) => {
              props.onSelectLang(code);
              setPending(code !== installedLang ? code : null);
            }}
            disabled={props.busy}
          />
          {pending ? (
            <Note
              tone="info"
              action={
                <Button
                  variant="primary"
                  onClick={props.onInstall}
                  disabled={props.busy}
                  testId={`${ROOT}--switch`}
                >
                  {tr("actionSwitch")}
                </Button>
              }
            >
              {tr("changeLangConfirm", { lang: LOCALE_LABELS[pending] })}
            </Note>
          ) : null}
        </div>
      ) : null}

      <TrustStrip locale={props.locale} onOpen={props.onOpenSource} />
      <SecurityPanel locale={props.locale} />
      <DetailsPanel locale={props.locale} rows={details} />
    </Panel>
  );
}
