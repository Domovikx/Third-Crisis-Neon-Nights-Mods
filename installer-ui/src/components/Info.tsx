import type { ReactNode } from "react";

import type { Locale } from "@/i18n";
import { t } from "@/i18n";
import { cx } from "@/ui/cx";
import { Row } from "@/ui/primitives";

import { styles } from "./Info.styles";

export const DETAILS_ROOT = "DetailsPanel";

export type DetailRow = { label: string; value: ReactNode | null; mono?: boolean };

/**
 * «Детали» — всегда развёрнуты (решение владельца 2026-12-02: ничего не
 * сворачиваем). Техника не мешает: она ниже главного блока.
 */
export function DetailsPanel(props: {
  locale: Locale;
  rows: DetailRow[];
  action?: ReactNode;
  result?: ReactNode;
}) {
  const rows = props.rows.filter((row) => row.value !== null && row.value !== "");
  if (!rows.length) return null;
  return (
    <div className={cx(styles.block)} data-testid={DETAILS_ROOT}>
      <div className={cx(styles.head)}>
        <h3 className={cx(styles.title)}>{t(props.locale, "detailsTitle")}</h3>
        {props.action ? <div className={cx(styles.action)}>{props.action}</div> : null}
      </div>
      {props.result}

      <div className={cx(styles.rows)}>
        {rows.map((row) => (
          <Row key={row.label} label={row.label} value={row.value} mono={row.mono} />
        ))}
      </div>
    </div>
  );
}
