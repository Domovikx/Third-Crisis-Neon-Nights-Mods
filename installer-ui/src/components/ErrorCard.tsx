import { useState } from "react";

import type { Locale } from "@/i18n";
import { errorText, t } from "@/i18n";
import { cx } from "@/ui/cx";
import { CopyIcon } from "@/ui/icons";
import { Button, Disclosure, Panel } from "@/ui/primitives";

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
 * Единая карточка ошибки: причина, лечение и выход (повтор, диагностика,
 * отчёт). Заменяет «Ошибка файловой системы» без продолжения.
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
  return (
    <Panel tone="danger" testId={ROOT}>
      <h2 className={cx(styles.title)}>{props.title}</h2>
      <p className={cx(styles.message)}>{errorText(props.locale, props.error)}</p>
      {io ? <p className={cx(styles.hint)}>{tr("errIoHint")}</p> : null}
      <div className={cx(styles.actions)}>
        <Button variant="primary" onClick={props.onRetry} testId={`${ROOT}--retry`}>
          {tr("retry")}
        </Button>
        <Button
          onClick={() => {
            void copyText(props.diagnostics).then(setCopied);
          }}
          icon={<CopyIcon size={14} />}
          testId={`${ROOT}--copy`}
        >
          {copied ? tr("diagnosticsCopied") : tr("actionCopyDiagnostics")}
        </Button>
        <Button variant="ghost" onClick={props.onReport} testId={`${ROOT}--report`}>
          {tr("feedbackReport")}
        </Button>
      </div>
      <Disclosure summary={t(props.locale, "detailsTitle")} testId={`${ROOT}--details`}>
        <pre className={cx(styles.code)}>{`${props.error}\n${props.diagnostics}`}</pre>
      </Disclosure>
    </Panel>
  );
}
