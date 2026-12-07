import type { Locale } from "@/i18n";
import { LOCALE_LABELS } from "@/i18n";

import { Chip } from "@/ui/primitives";
import { cx } from "@/ui/cx";

import { styles } from "./LanguageList.styles";

export const ROOT = "LanguageList";

/**
 * Состав перевода: все языки, которые уже лежат в установке. Это не выбор —
 * кнопок и галочек нет (решение владельца 2026-12-02): игра запустится на языке
 * интерфейса, сменить можно плашкой языка в правом нижнем углу игры.
 */
export function LanguageList(props: { codes: Locale[] }) {
  return (
    <div className={cx(styles.grid)} data-testid={ROOT}>
      {props.codes.map((code) => (
        <Chip
          key={code}
          language
          lang={code}
          testId={`${ROOT}--${code}`}
          icon={
            <img
              className="flag-dot"
              src={`/flags/${code}.svg`}
              alt=""
              aria-hidden
              loading="lazy"
            />
          }
        >
          {LOCALE_LABELS[code]}
        </Chip>
      ))}
    </div>
  );
}
