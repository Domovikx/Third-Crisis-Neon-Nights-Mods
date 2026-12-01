import type { Locale } from "@/i18n";
import { LOCALE_LABELS } from "@/i18n";
import { cx } from "@/ui/cx";
import { CheckIcon } from "@/ui/icons";

import { styles } from "./LanguageGrid.styles";

export const ROOT = "LanguageGrid";

type Props = {
  codes: Locale[];
  value: Locale | null;
  onChange: (code: Locale) => void;
  disabled?: boolean;
};

/**
 * Выбор языка ПЕРЕВОДА (не интерфейса): сетка чипов с флагами и родными
 * названиями. Стрелки/Home/End двигают выбор, пробел и Enter выбирают —
 * обычная семантика радиогруппы без библиотек.
 */
export function LanguageGrid({ codes, value, onChange, disabled = false }: Props) {
  const move = (delta: number, from: number) => {
    const next = (from + delta + codes.length) % codes.length;
    onChange(codes[next]);
  };

  return (
    <div
      className={cx(styles.grid)}
      role="radiogroup"
      data-testid={ROOT}
      onKeyDown={(event) => {
        const index = value ? codes.indexOf(value) : -1;
        if (event.key === "ArrowRight" || event.key === "ArrowDown") {
          event.preventDefault();
          move(1, Math.max(0, index));
        } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
          event.preventDefault();
          move(-1, Math.max(0, index));
        } else if (event.key === "Home") {
          event.preventDefault();
          onChange(codes[0]);
        } else if (event.key === "End") {
          event.preventDefault();
          onChange(codes[codes.length - 1]);
        }
      }}
    >
      {codes.map((code) => {
        const selected = code === value;
        // Roving tabindex: в группу входят одним Tab — на выбранном чипе.
        const tabIndex = value ? (selected ? 0 : -1) : 0;
        return (
          <button
            key={code}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={disabled ? -1 : tabIndex}
            disabled={disabled}
            className={cx(styles.chip, selected && styles.chipSelected)}
            data-testid={`${ROOT}--${code}`}
            onClick={() => onChange(code)}
          >
            <img
              className={cx(styles.flag)}
              src={`/flags/${code}.svg`}
              alt=""
              aria-hidden
              loading="lazy"
            />
            <span>{LOCALE_LABELS[code]}</span>
            {selected ? (
              <span className={cx(styles.check)} aria-hidden>
                <CheckIcon size={13} />
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
