import { useEffect, useRef, useState } from "react";

import { cx } from "@/ui/cx";

import { styles } from "./OverflowMenu.styles";

export const ROOT = "OverflowMenu";

export type OverflowItem = { id: string; label: string; danger?: boolean; onSelect: () => void };

/**
 * Вторичные действия под «⋯»: проверка, смена языка, выбор папки и удаление
 * (последним, отделённым). Один primary на экране — это и есть его смысл.
 */
export function OverflowMenu(props: { items: OverflowItem[]; label: string }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  return (
    <div
      className={cx(styles.root)}
      ref={rootRef}
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpen(false);
        if (event.key === "Tab") setOpen(false);
      }}
    >
      <button
        type="button"
        className={cx(styles.trigger)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={props.label}
        data-testid={ROOT}
        onClick={() => setOpen((value) => !value)}
      >
        ⋯
      </button>
      {open ? (
        <ul role="menu" className={cx(styles.menu)}>
          {props.items.map((item) => (
            <li key={item.id} role="none">
              <button
                type="button"
                role="menuitem"
                className={cx(styles.item, item.danger && styles.itemDanger)}
                data-testid={`${ROOT}--${item.id}`}
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
