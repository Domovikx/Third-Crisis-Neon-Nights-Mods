import type { Locale } from "@/i18n";
import { LOCALE_LABELS, t } from "@/i18n";
import type { GameInfo, PayloadStatus } from "@/core/types";
import { cx } from "@/ui/cx";
import { Panel } from "@/ui/primitives";
import { PlayIcon } from "@/ui/icons";
import { Actions } from "@/components/Actions";
import { LanguageGrid } from "@/components/LanguageGrid";
import { DetailsPanel, type DetailRow } from "@/components/Info";
import { SecurityPanel, TrustStrip } from "@/components/Safety";

import { styles } from "./cards.styles";

export const ROOT = "InstallCard";

/** S2: игра найдена, перевода нет. Все действия видны, недоступные — disabled. */
export function InstallCard(props: {
  locale: Locale;
  game: GameInfo;
  payload: PayloadStatus;
  langs: Locale[];
  selected: Locale | null;
  busy: boolean;
  onSelect: (lang: Locale) => void;
  onInstall: () => void;
  onPlay: () => void;
  onOpenFolder: () => void;
  onVerify: () => void;
  onUninstall: () => void;
  onOpenSource: () => void;
}) {
  const tr = (key: Parameters<typeof t>[1], vars?: Record<string, string | number>) =>
    t(props.locale, key, vars);
  const { selected } = props;
  const langName = selected ? LOCALE_LABELS[selected] : "";

  const details: DetailRow[] = [
    { label: tr("gameFolder"), value: props.game.path },
    { label: tr("steamBuild"), value: props.game.buildId },
    { label: tr("detailsPackage"), value: props.payload.version },
    { label: tr("rowFiles"), value: props.payload.langs.length },
  ];

  const reasons = {
    noLang: tr("pickLangFirst"),
    noPackage: tr("whyNoPackage"),
    busy: tr("whyBusy"),
    notInstalled: tr("whyNotInstalled"),
  };
  const blocked = props.busy ? reasons.busy : null;

  return (
    <Panel testId={ROOT}>
      <h2 className={cx(styles.langTitle)}>Third Crisis: Neon Nights</h2>
      <p className={cx(styles.path)} title={props.game.path}>
        {props.game.path}
      </p>

      <h3 className={cx(styles.langTitle)}>{tr("startLangLabel")}</h3>
      <LanguageGrid
        codes={props.langs}
        value={props.selected}
        onChange={props.onSelect}
        disabled={props.busy}
      />
      <p className={cx(styles.muted)}>{tr("langsIncluded", { count: props.langs.length })}</p>
      {selected ? (
        <p className={cx(styles.muted)}>{tr("installWhatHappens", { lang: langName })}</p>
      ) : null}

      <Actions
        locale={props.locale}
        items={[
          {
            id: "install",
            label: selected ? tr("actionInstallWithLang", { lang: langName }) : tr("pickLangFirst"),
            variant: "primary",
            disabled: !selected || props.busy,
            reason: blocked ?? reasons.noLang,
            onClick: props.onInstall,
          },
          {
            id: "play",
            label: tr("actionPlay"),
            icon: <PlayIcon size={15} />,
            disabled: props.busy,
            reason: reasons.busy,
            onClick: props.onPlay,
          },
          {
            id: "folder",
            label: tr("actionOpenFolder"),
            disabled: props.busy,
            reason: reasons.busy,
            onClick: props.onOpenFolder,
          },
          {
            id: "update",
            label: tr("actionUpdate"),
            disabled: true,
            reason: reasons.notInstalled,
            onClick: props.onInstall,
          },
          {
            id: "verify",
            label: tr("actionVerify"),
            disabled: true,
            reason: reasons.notInstalled,
            onClick: props.onVerify,
          },
          {
            id: "uninstall",
            label: tr("actionUninstall"),
            variant: "danger",
            disabled: true,
            reason: reasons.notInstalled,
            onClick: props.onUninstall,
          },
        ]}
      />

      <TrustStrip locale={props.locale} onOpen={props.onOpenSource} />
      <SecurityPanel locale={props.locale} />
      <DetailsPanel locale={props.locale} rows={details} />
    </Panel>
  );
}
