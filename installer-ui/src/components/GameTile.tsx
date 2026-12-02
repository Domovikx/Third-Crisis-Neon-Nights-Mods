import type { Locale } from "@/i18n";
import { t } from "@/i18n";
import { cx } from "@/ui/cx";

import { styles } from "./GameTile.styles";

export const ROOT = "GameTile";

/**
 * Как выглядит панель языков в игре: реальный скриншот из игры (не рисунок),
 * чтобы человек узнал её, когда нажмёт F9. Скриншот — `public/game-language-panel.jpg`.
 */
export function GameTile(props: { locale: Locale; lang?: string | null }) {
  return (
    <div className={cx(styles.root)} data-testid={ROOT}>
      <img
        className={cx(styles.shot)}
        src="/game-language-panel.jpg"
        alt=""
        width={900}
        height={339}
        loading="lazy"
      />
      <p className={cx(styles.note)} data-testid={`${ROOT}--caption`}>
        {t(props.locale, "inGameTileCaption")}
      </p>
    </div>
  );
}
