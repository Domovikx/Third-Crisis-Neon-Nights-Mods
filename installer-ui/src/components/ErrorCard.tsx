import { useState } from "react";

import type { Locale } from "@/i18n";
import { errorText, isKnownError, t } from "@/i18n";
import { cx } from "@/ui/cx";
import { CopyIcon, ExternalIcon, WarningIcon } from "@/ui/icons";

import { styles } from "./ErrorCard.styles";

export const ROOT = "ErrorCard";

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Ошибка — блок внутри карточки, не отдельная панель: левая полоса, иконка,
 * слово. Без цветного фона (R-9.4). Действия — ссылками, главная плита
 * состояния называется «Повторить».
 */
export function ErrorCard(props: {
  locale: Locale;
  error: string;
  title: string;
  diagnostics: string;
  onRetry: () => void;
  onReport: () => void;
}) {
  const tr = (key: Parameters<typeof t>[1]) => t(props.locale, key);
  const [copied, setCopied] = useState(false);
  const io = props.error.startsWith("io");
  // Сырой `payload-missing: C:\…` — только для неизвестных кодов: понятный
  // текст уже показан, путь в ошибке ничего не даёт человеку (BUG-0058.3).
  const rawDetails = isKnownError(props.error) ? null : props.error;
  return (
    <div className={cx(styles.root)} data-testid={ROOT} role="alert">
      <div className={cx(styles.head)}>
        <span className={cx(styles.icon)} aria-hidden>
          <WarningIcon size={16} />
        </span>
        <h2 className={cx(styles.title)}>{props.title}</h2>
      </div>
      <p className={cx(styles.message)}>{errorText(props.locale, props.error)}</p>
      {io ? <p className={cx(styles.hint)}>{tr("errIoHint")}</p> : null}
      <div className={cx(styles.actions)}>
        <button
          type="button"
          className={cx(styles.link)}
          onClick={props.onRetry}
          data-testid={`${ROOT}--retry`}
        >
          <span>{tr("retry")}</span>
        </button>
        <button
          type="button"
          className={cx(styles.link)}
          onClick={() => {
            void copyText(props.diagnostics).then(setCopied);
          }}
          data-testid={`${ROOT}--copy`}
        >
          <CopyIcon size={12} />
          <span>{copied ? tr("diagnosticsCopied") : tr("actionCopyDiagnostics")}</span>
        </button>
        <button
          type="button"
          className={cx(styles.link)}
          onClick={props.onReport}
          data-testid={`${ROOT}--report`}
        >
          <span>{tr("feedbackReport")}</span>
          <ExternalIcon size={12} />
        </button>
      </div>
      {rawDetails ? (
        <pre className={cx(styles.code)} data-testid={`${ROOT}--details`}>
          {rawDetails}
        </pre>
      ) : null}
    </div>
  );
}
