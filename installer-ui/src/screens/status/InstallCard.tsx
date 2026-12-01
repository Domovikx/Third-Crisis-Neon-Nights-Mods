import type { Locale } from "@/i18n";
import { LOCALE_LABELS, t } from "@/i18n";
import type { GameInfo, PayloadStatus } from "@/core/types";
import { cx } from "@/ui/cx";
import { Button, Note, Panel } from "@/ui/primitives";
import { LanguageGrid } from "@/components/LanguageGrid";
import { DetailsPanel, type DetailRow } from "@/components/Info";
import { SecurityPanel, TrustStrip } from "@/components/Safety";

import { styles } from "./cards.styles";

export const ROOT = "InstallCard";

/** S2: игра найдена, перевода нет — главный первый экран. */
export function InstallCard(props: {
  locale: Locale;
  game: GameInfo;
  payload: PayloadStatus;
  langs: Locale[];
  selected: Locale | null;
  busy: boolean;
  onSelect: (lang: Locale) => void;
  onInstall: () => void;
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

  return (
    <Panel testId={ROOT}>
      <div className={cx(styles.summary)}>
        <h2 className={cx(styles.langTitle)}>Third Crisis: Neon Nights</h2>
      </div>
      <p className={cx(styles.path)} title={props.game.path}>
        {props.game.path}
      </p>

      <h3 className={cx(styles.langTitle)}>{tr("langPickLabel")}</h3>
      <LanguageGrid
        codes={props.langs}
        value={props.selected}
        onChange={props.onSelect}
        disabled={props.busy}
      />

      {props.locale === "en" && !props.selected ? (
        <p className={cx(styles.muted)}>{tr("langPickNoteEn")}</p>
      ) : null}
      {selected ? (
        <p className={cx(styles.muted)}>{tr("installWhatHappens", { lang: langName })}</p>
      ) : null}

      <TrustStrip locale={props.locale} onOpen={props.onOpenSource} />
      <SecurityPanel locale={props.locale} />
      <DetailsPanel locale={props.locale} rows={details} />

      {props.langs.length === 0 ? <Note tone="warn">{tr("payloadMissingTitle")}</Note> : null}

      <div className={cx(styles.actions)}>
        {selected ? (
          <Button
            variant="primary"
            onClick={props.onInstall}
            disabled={props.busy}
            testId={`${ROOT}--install`}
          >
            {tr("actionInstallWithLang", { lang: langName })}
          </Button>
        ) : (
          <span className={cx(styles.muted)}>{tr("pickLangFirst")}</span>
        )}
      </div>
    </Panel>
  );
}
