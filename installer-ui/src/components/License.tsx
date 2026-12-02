import { t } from "@/i18n";
import type { Locale } from "@/i18n";
import { cx } from "@/ui/cx";
import { Panel } from "@/ui/primitives";

import { styles } from "./License.styles";

export const ROOT = "LicensePanel";

/** Лицензия и отказ от ответственности (R-5) — видимым блоком, не в «⋯». */
export function LicensePanel(props: { locale: Locale }) {
  const tr = (key: Parameters<typeof t>[1]) => t(props.locale, key);
  const points = [
    "licenseFan",
    "licenseCopy",
    "licenseAdult",
    "licenseAsIs",
    "licenseArt",
    "licenseRemove",
  ] as const;
  return (
    <Panel testId={ROOT}>
      <h2 className={cx(styles.title)}>{tr("licenseTitle")}</h2>
      <ul className={cx(styles.list)}>
        {points.map((key) => (
          <li key={key}>{tr(key)}</li>
        ))}
      </ul>
    </Panel>
  );
}
