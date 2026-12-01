import { installPercent } from "@/core/flow";
import type { InstallProgress, ModOperation } from "@/core/types";
import type { Locale } from "@/i18n";
import { LOCALE_LABELS, t } from "@/i18n";
import { Button, Panel, ProgressBar } from "@/ui/primitives";
import { cx } from "@/ui/cx";
import { ErrorCard } from "@/components/ErrorCard";
import { styles } from "./status/cards.styles";

export const ROOT = "Progress";

/** Имя файла без пути: путь ничего не сообщает и занимает всю строку. */
function fileName(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

export function Progress(props: {
  locale: Locale;
  op: ModOperation | null;
  lang: Locale | null;
  progress: InstallProgress | null;
  error: string | null;
  diagnostics: string;
  onRetry: () => void;
  onBack: () => void;
  onReport: () => void;
}) {
  const { locale, op, progress, error } = props;
  const tr = (key: Parameters<typeof t>[1], vars?: Record<string, string | number>) =>
    t(locale, key, vars);
  const percent = installPercent(progress);
  const langName = props.lang ? LOCALE_LABELS[props.lang] : "";
  const title =
    op === "update"
      ? tr("opUpdateTitle")
      : props.lang
        ? tr("opInstallLangTitle", { lang: langName })
        : tr("opInstallTitle");

  return (
    <div className={cx(styles.stack)} data-testid={ROOT}>
      <h1 className={cx(styles.title)}>{title}</h1>

      {error ? (
        <ErrorCard
          locale={locale}
          error={error}
          title={tr("opFailedTitle")}
          diagnostics={props.diagnostics}
          onRetry={props.onRetry}
          onReport={props.onReport}
        />
      ) : (
        <Panel>
          <ProgressBar value={percent} />
          <div className={cx(styles.headRow)}>
            <span className={cx(styles.muted)}>
              {progress
                ? tr("progressFile", {
                    done: progress.done,
                    total: progress.total,
                    path: fileName(progress.path),
                  })
                : title}
            </span>
            <span className={cx(styles.muted)}>{percent}%</span>
          </div>
          <p className={cx(styles.muted)}>{tr("progressHint")}</p>
        </Panel>
      )}

      {error ? (
        <div className={cx(styles.actionsStart)}>
          <Button variant="ghost" onClick={props.onBack} testId={`${ROOT}--back`}>
            {tr("back")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
