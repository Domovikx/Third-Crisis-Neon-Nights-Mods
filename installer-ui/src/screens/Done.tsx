import { formatBytes } from "@/core/format";
import type { InstallResult, ModOperation } from "@/core/types";
import type { Locale } from "@/i18n";
import { LOCALE_LABELS, t } from "@/i18n";
import { Button, Panel, Row } from "@/ui/primitives";
import { cx } from "@/ui/cx";
import { GameTile } from "@/components/GameTile";
import { PlayIcon } from "@/ui/icons";
import { styles } from "./status/cards.styles";

export const ROOT = "Done";

/**
 * «Готово» — передача эстафеты, а не отчёт: primary здесь «Играть», потому что
 * после установки человек хочет игру, а не проверку файлов.
 */
export function Done(props: {
  locale: Locale;
  op: ModOperation | null;
  result: InstallResult | null;
  onPlay: () => void;
  onOpenFolder: () => void;
  onBack: () => void;
}) {
  const { locale, op, result } = props;
  const tr = (key: Parameters<typeof t>[1], vars?: Record<string, string | number>) =>
    t(locale, key, vars);
  const title = op === "update" ? tr("doneUpdateTitle") : tr("doneInstallTitle");
  const lang = result?.lang ?? null;
  const langName = lang ? (LOCALE_LABELS[lang as Locale] ?? lang) : null;

  return (
    <div className={cx(styles.stack)} data-testid={ROOT}>
      <h1 className={cx(styles.title)}>{title}</h1>
      {langName ? (
        <p className={cx(styles.lead)}>{tr("doneLangLine", { lang: langName })}</p>
      ) : null}
      <p className={cx(styles.muted)}>{tr("doneNextLine")}</p>

      <div className={cx(styles.actionsStart)}>
        <Button
          variant="primary"
          onClick={props.onPlay}
          icon={<PlayIcon size={15} />}
          testId={`${ROOT}--play`}
        >
          {tr("actionPlay")}
        </Button>
        <Button onClick={props.onOpenFolder} testId={`${ROOT}--folder`}>
          {tr("actionOpenFolder")}
        </Button>
        <Button variant="ghost" onClick={props.onBack} testId={`${ROOT}--back`}>
          {tr("back")}
        </Button>
      </div>

      <GameTile locale={locale} lang={lang} />

      {result ? (
        <Panel testId={`${ROOT}--summary`}>
          <Row label={tr("doneCopied")} value={result.copied} />
          <Row label={tr("doneSkipped")} value={result.skipped} />
          {result.removedStale.length ? (
            <Row label={tr("doneRemoved")} value={result.removedStale.length} />
          ) : null}
          <Row label={tr("doneSize")} value={formatBytes(result.bytes)} />
          <Row label={tr("doneVersion")} value={result.payloadVersion ?? "—"} />
        </Panel>
      ) : null}
    </div>
  );
}
