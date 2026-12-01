import type { Locale } from "@/i18n";
import { LOCALE_LABELS, t } from "@/i18n";
import { cx } from "@/ui/cx";

import { styles } from "./GameTile.styles";

export const ROOT = "GameTile";

/**
 * Скетч панели языков мода в игре: человек должен УВИДЕТЬ, что искать по F9,
 * а не читать «переключается в меню мода». Чистый CSS, скринридер текст панели
 * не читает — подпись рядом обычным текстом.
 */
export function GameTile(props: { locale: Locale; lang: string | null }) {
  const codes = ["ru", "de", "es", "zh"] as const;
  const active = props.lang ?? "de";
  return (
    <div className={cx(styles.root)} data-testid={ROOT}>
      <div className={cx(styles.panel)} aria-hidden="true">
        <div className={cx(styles.caption)}>LANGUAGE</div>
        <div className={cx(styles.tiles)}>
          {codes.map((code) => (
            <div key={code} className={cx(styles.tile, code === active && styles.tileActive)}>
              <span className={cx(styles.code)}>{code.toUpperCase()}</span>
              <span className={cx(styles.name)}>{LOCALE_LABELS[code]}</span>
            </div>
          ))}
        </div>
        <div className={cx(styles.f9)}>F9</div>
      </div>
      <p className={cx(styles.note)} data-testid={`${ROOT}--caption`}>
        {t(props.locale, "inGameTileCaption")}
      </p>
    </div>
  );
}
