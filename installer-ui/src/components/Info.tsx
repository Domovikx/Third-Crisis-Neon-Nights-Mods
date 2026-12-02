import type { ReactNode } from "react";

import type { Locale } from "@/i18n";
import { t } from "@/i18n";
import { cx } from "@/ui/cx";
import { Disclosure, Row } from "@/ui/primitives";

import { styles } from "./Info.styles";

export const DETAILS_ROOT = "DetailsPanel";

export type DetailRow = { label: string; value: ReactNode | null };

/** «Детали» — техника, которая раньше занимала главное место на экране. */
export function DetailsPanel(props: { locale: Locale; rows: DetailRow[] }) {
  const rows = props.rows.filter((row) => row.value !== null && row.value !== "");
  if (!rows.length) return null;
  return (
    <Disclosure summary={t(props.locale, "detailsTitle")} testId={DETAILS_ROOT}>
      <div className={cx(styles.rows)}>
        {rows.map((row) => (
          <Row key={row.label} label={row.label} value={row.value} />
        ))}
      </div>
    </Disclosure>
  );
}
