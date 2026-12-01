import type { ReactNode } from "react";

import type { Locale } from "@/i18n";
import { t } from "@/i18n";
import { cx } from "@/ui/cx";
import { Disclosure, Row } from "@/ui/primitives";

import { styles } from "./Info.styles";

export const DETAILS_ROOT = "DetailsPanel";
export const UPDATE_ROOT = "UpdateBanner";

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

/** Полоса «доступно обновление»: тон info, не warn — обновление не поломка. */
export function UpdateBanner(props: {
  locale: Locale;
  from: string | null;
  to: string | null;
  onWhatsNew: () => void;
}) {
  const tr = (key: Parameters<typeof t>[1], vars?: Record<string, string | number>) =>
    t(props.locale, key, vars);
  return (
    <div className={cx(styles.banner)} data-testid={UPDATE_ROOT}>
      <span>{tr("updateAvailable", { from: props.from ?? "", to: props.to ?? "" })}</span>
      <button
        type="button"
        className={cx(styles.bannerLink)}
        onClick={props.onWhatsNew}
        data-testid={`${UPDATE_ROOT}--whats-new`}
      >
        {tr("whatsNew")}
      </button>
    </div>
  );
}
