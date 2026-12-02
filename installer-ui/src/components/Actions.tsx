import type { ReactNode } from "react";

import type { Locale } from "@/i18n";
import { t } from "@/i18n";
import { cx } from "@/ui/cx";
import { Button } from "@/ui/primitives";

import { styles } from "./Actions.styles";

export const ROOT = "Actions";

export type ActionItem = {
  id: string;
  label: string;
  variant?: "primary" | "default" | "danger" | "ghost";
  icon?: ReactNode;
  disabled?: boolean;
  /** Почему кнопка недоступна — показывается рядом и в title. */
  reason?: string;
  onClick: () => void;
};

/**
 * Ряд действий менеджера. Требование R-2: ни одно действие не прячется —
 * недоступное стоит на месте, но disabled, и рядом написана причина.
 */
export function Actions(props: { locale: Locale; items: ActionItem[] }) {
  const reasons = [
    ...new Set(
      props.items
        .filter((item) => item.disabled && item.reason)
        .map((item) => item.reason as string),
    ),
  ];
  return (
    <div className={cx(styles.root)} data-testid={ROOT}>
      <div className={cx(styles.row)}>
        {props.items.map((item) => (
          <Button
            key={item.id}
            variant={item.variant}
            icon={item.icon}
            disabled={item.disabled}
            title={item.disabled ? item.reason : undefined}
            onClick={item.onClick}
            testId={`${ROOT}--${item.id}`}
          >
            {item.label}
          </Button>
        ))}
      </div>
      {reasons.length ? (
        <p className={cx(styles.reasons)} data-testid={`${ROOT}--reasons`}>
          {t(props.locale, "disabledReasons", { list: reasons.join("; ") })}
        </p>
      ) : null}
    </div>
  );
}
