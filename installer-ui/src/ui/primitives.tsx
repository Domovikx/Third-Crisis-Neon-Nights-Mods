import type { ReactNode } from "react";
import { useId, useState } from "react";

import { ChevronDownIcon } from "./icons";
import { cx } from "./cx";
import { styles } from "./primitives.styles";

type ButtonVariant = "primary" | "default" | "danger" | "ghost";

export function Button(props: {
  children: ReactNode;
  onClick?: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  testId?: string;
  icon?: ReactNode;
  title?: string;
}) {
  const { children, onClick, variant = "default", disabled = false, testId, icon, title } = props;
  return (
    <button
      type="button"
      className={cx(
        styles.button,
        variant === "primary" && styles.primary,
        variant === "danger" && styles.danger,
        variant === "ghost" && styles.ghost,
      )}
      onClick={onClick}
      disabled={disabled}
      title={title}
      data-testid={testId}
    >
      {icon}
      <span className={cx(styles.buttonLabel)}>{children}</span>
    </button>
  );
}

export function Panel(props: {
  children: ReactNode;
  testId?: string;
  tone?: "default" | "ok" | "warn" | "danger";
}) {
  const { tone = "default" } = props;
  return (
    <section
      className={cx(
        styles.panel,
        tone === "ok" && styles.panelOk,
        tone === "warn" && styles.panelWarn,
        tone === "danger" && styles.panelDanger,
      )}
      data-testid={props.testId}
    >
      {props.children}
    </section>
  );
}

export function Note(props: {
  children: ReactNode;
  tone?: "info" | "ok" | "warn" | "error";
  title?: string;
  action?: ReactNode;
}) {
  const { children, tone = "info", title, action } = props;
  return (
    <div
      className={cx(
        styles.note,
        tone === "ok" && styles.noteOk,
        tone === "warn" && styles.noteWarn,
        tone === "error" && styles.noteError,
      )}
    >
      <div className={cx(styles.noteBody, action ? styles.noteWithAction : null)}>
        <div>
          {title ? <div className={cx(styles.noteTitle)}>{title}</div> : null}
          {children}
        </div>
        {action ? <div className={cx(styles.noteAction)}>{action}</div> : null}
      </div>
    </div>
  );
}

export function Badge(props: {
  children: ReactNode;
  tone?: "ok" | "warn" | "info" | "neutral";
  testId?: string;
}) {
  const { tone = "neutral" } = props;
  return (
    <span
      className={cx(
        styles.badge,
        tone === "ok" && styles.badgeOk,
        tone === "warn" && styles.badgeWarn,
        tone === "info" && styles.badgeInfo,
      )}
      data-testid={props.testId}
    >
      {props.children}
    </span>
  );
}

/** Раскрывашка: кнопка с `aria-expanded`, содержимое монтируется по клику. */
export function Disclosure(props: {
  summary: ReactNode;
  children: ReactNode;
  testId?: string;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(props.defaultOpen ?? false);
  const id = useId();
  return (
    <div className={cx(styles.disclosure)} data-testid={props.testId}>
      <button
        type="button"
        className={cx(styles.disclosureButton)}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && open) setOpen(false);
        }}
      >
        <span
          className={cx(styles.disclosureChevron)}
          style={{ transform: open ? "rotate(0deg)" : "rotate(-90deg)" }}
        >
          <ChevronDownIcon size={14} />
        </span>
        <span>{props.summary}</span>
      </button>
      {open ? (
        <div id={id} className={cx(styles.disclosureBody)}>
          {props.children}
        </div>
      ) : null}
    </div>
  );
}

/** Чип: статический (доверие) или интерактивный (выбор языка). */
export function Chip(props: {
  children: ReactNode;
  icon?: ReactNode;
  selected?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  testId?: string;
  role?: "radio";
  checked?: boolean;
  tabIndex?: number;
  title?: string;
}) {
  const { selected, onClick, disabled, testId, icon, title } = props;
  const className = cx(styles.chip, selected && styles.chipSelected, onClick && styles.chipButton);
  if (!onClick) {
    return (
      <span className={className} data-testid={testId} title={title}>
        {icon}
        {props.children}
      </span>
    );
  }
  return (
    <button
      type="button"
      className={className}
      onClick={onClick}
      disabled={disabled}
      title={title}
      role={props.role}
      aria-checked={props.role === "radio" ? Boolean(selected) : undefined}
      tabIndex={props.tabIndex}
      data-testid={testId}
    >
      {icon}
      {props.children}
    </button>
  );
}

export function Skeleton() {
  return (
    <div className={cx(styles.skeleton)} aria-hidden="true">
      <span className={cx(styles.skeletonRow)} style={{ width: "45%" }} />
      <span className={cx(styles.skeletonRow)} style={{ width: "70%" }} />
      <span className={cx(styles.skeletonRow)} style={{ width: "60%" }} />
    </div>
  );
}

export function ProgressBar(props: { value: number }) {
  const width = `${Math.min(100, Math.max(0, props.value))}%`;
  return (
    <div className={cx(styles.progressTrack)}>
      <div className={cx(styles.progressFill)} style={{ width }} />
    </div>
  );
}

export function Row(props: { label: string; value: ReactNode; mono?: boolean }) {
  const { mono = true } = props;
  return (
    <div className={cx(styles.row)}>
      <span className={cx(styles.rowLabel)}>{props.label}</span>
      <span className={cx(styles.rowValue, mono ? styles.rowValueMono : null)}>{props.value}</span>
    </div>
  );
}
