import type { Locale } from "@/i18n";
import { LOCALE_LABELS } from "@/i18n";
import { cx } from "@/ui/cx";

import { styles } from "./LanguageList.styles";

export const ROOT = "LanguageList";

/**
 * Состав перевода: все языки, которые уже лежат в установке. Это не выбор —
 * кнопок и галочек нет (решение владельца 2026-12-02): игра запустится на языке
 * интерфейса, сменить можно в игре по F9.
 */
export function LanguageList(props: { codes: Locale[] }) {
  return (
    <div className={cx(styles.grid)} data-testid={ROOT}>
      {props.codes.map((code) => (
        <span key={code} className={cx(styles.chip)} data-testid={`${ROOT}--${code}`}>
          <img
            className={cx(styles.flag)}
            src={`/flags/${code}.svg`}
            alt=""
            aria-hidden
            loading="lazy"
          />
          <span>{LOCALE_LABELS[code]}</span>
        </span>
      ))}
    </div>
  );
}
