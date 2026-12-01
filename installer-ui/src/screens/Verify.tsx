import type { VerifyResult } from "@/core/types";
import type { Locale } from "@/i18n";
import { errorText, t } from "@/i18n";
import { Button, Disclosure, Note, Panel, Row } from "@/ui/primitives";
import { cx } from "@/ui/cx";
import { PlayIcon } from "@/ui/icons";
import { styles } from "./status/cards.styles";

export const ROOT = "Verify";

const MAX_DETAILS = 30;

/**
 * Проверка — вердикт с действием: «всё на месте» ведёт в игру, «не хватает
 * файлов» ведёт в обновление. Раньше это была страница-тупик со счётчиками.
 */
export function Verify(props: {
  locale: Locale;
  result: VerifyResult | null;
  busy: boolean;
  error: string | null;
  canUpdate: boolean;
  onUpdate: () => void;
  onPlay: () => void;
  onBack: () => void;
}) {
  const { locale, result, busy, error } = props;
  const tr = (key: Parameters<typeof t>[1], vars?: Record<string, string | number>) =>
    t(locale, key, vars);

  const details = result
    ? [...result.missing, ...result.modified.map((item) => item.path), ...result.unlisted]
    : [];
  const ok = Boolean(result?.installed && result.ok);

  return (
    <div className={cx(styles.stack)} data-testid={ROOT}>
      <h1 className={cx(styles.title)}>{tr("verifyTitle")}</h1>

      {error ? <Note tone="error">{errorText(locale, error)}</Note> : null}
      {busy ? <Note>{tr("verifyRunning")}</Note> : null}

      {!busy && result ? (
        <>
          {!result.installed ? (
            <Note tone="warn">{tr("verifyNotInstalled")}</Note>
          ) : result.ok ? (
            <Note tone="ok">{tr("verifyOk", { count: result.checked })}</Note>
          ) : (
            <Note tone="error">{tr("verifyMissing", { count: result.missing.length })}</Note>
          )}

          {result.installed ? (
            <Panel testId={`${ROOT}--summary`}>
              <Row label={tr("rowChecked")} value={result.checked} />
              <Row label={tr("rowModified")} value={result.modified.length} />
              <Row label={tr("rowUnlisted")} value={result.unlisted.length} />
            </Panel>
          ) : null}

          {details.length ? (
            <Disclosure summary={tr("verifyShowFiles")} testId={`${ROOT}--details`}>
              <ul className={cx(styles.fileList)}>
                {details.slice(0, MAX_DETAILS).map((path) => (
                  <li key={path}>{path}</li>
                ))}
              </ul>
            </Disclosure>
          ) : null}
        </>
      ) : null}

      <div className={cx(styles.actionsStart)}>
        {!busy && result ? (
          ok ? (
            <Button
              variant="primary"
              onClick={props.onPlay}
              icon={<PlayIcon size={15} />}
              testId={`${ROOT}--play`}
            >
              {tr("actionPlay")}
            </Button>
          ) : result.installed && props.canUpdate ? (
            <Button variant="primary" onClick={props.onUpdate} testId={`${ROOT}--update`}>
              {tr("actionUpdate")}
            </Button>
          ) : null
        ) : null}
        <Button variant="ghost" onClick={props.onBack} testId={`${ROOT}--back`}>
          {tr("back")}
        </Button>
      </div>
    </div>
  );
}
