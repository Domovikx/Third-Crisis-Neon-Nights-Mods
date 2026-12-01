import type { GameInfo, UninstallResult } from "@/core/types";
import type { Locale } from "@/i18n";
import { errorText, t } from "@/i18n";
import { Button, Note, Panel, Row } from "@/ui/primitives";
import { cx } from "@/ui/cx";
import { PlayIcon } from "@/ui/icons";
import { styles } from "./status/cards.styles";

export const ROOT = "Uninstall";

/**
 * Удаление: подтверждение без чекбокса (операция обратима переустановкой) и
 * финал с «Играть» — игра в оригинале тоже нормальный результат.
 */
export function Uninstall(props: {
  locale: Locale;
  game: GameInfo | null;
  busy: boolean;
  result: UninstallResult | null;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
  onPlay: () => void;
  onBack: () => void;
}) {
  const { locale, game, busy, result, error } = props;
  const tr = (key: Parameters<typeof t>[1], vars?: Record<string, string | number>) =>
    t(locale, key, vars);

  return (
    <div className={cx(styles.stack)} data-testid={ROOT}>
      <h1 className={cx(styles.title)}>{result ? tr("uninstallDone") : tr("uninstallTitle")}</h1>

      {error ? <Note tone="error">{errorText(locale, error)}</Note> : null}

      {result ? (
        <>
          <p className={cx(styles.lead)}>{tr("uninstallDoneLine")}</p>
          <Note tone={result.kept.length ? "warn" : "ok"}>
            {tr("uninstallDeleted", { count: result.deleted.length })}
          </Note>
          <Panel testId={`${ROOT}--summary`}>
            <Row label={tr("rowKept")} value={result.kept.length} />
            <Row label={tr("rowDirs")} value={result.removedDirs.length} />
          </Panel>
          <div className={cx(styles.actionsStart)}>
            <Button
              variant="primary"
              onClick={props.onPlay}
              icon={<PlayIcon size={15} />}
              testId={`${ROOT}--play`}
            >
              {tr("actionPlay")}
            </Button>
            <Button variant="ghost" onClick={props.onBack} testId={`${ROOT}--back`}>
              {tr("back")}
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className={cx(styles.lead)}>{tr("uninstallBody")}</p>
          {game ? <p className={cx(styles.path)}>{game.path}</p> : null}
          <div className={cx(styles.actionsStart)}>
            <Button
              variant="danger"
              onClick={props.onConfirm}
              disabled={busy}
              testId={`${ROOT}--confirm`}
            >
              {tr("uninstallConfirm")}
            </Button>
            <Button
              variant="ghost"
              onClick={props.onCancel}
              disabled={busy}
              testId={`${ROOT}--cancel`}
            >
              {tr("uninstallCancel")}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
