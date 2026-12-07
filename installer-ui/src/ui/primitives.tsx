import type { ReactNode, RefObject } from "react";

import { cx } from "./cx";
import { styles } from "./primitives.styles";

type ButtonVariant = "primary" | "danger" | "confirm" | "ghost" | "default";

export function Button(props: {
  children: ReactNode;
  onClick?: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  testId?: string;
  icon?: ReactNode;
  title?: string;
  buttonRef?: RefObject<HTMLButtonElement | null>;
}) {
  const {
    children,
    onClick,
    variant = "primary",
    disabled = false,
    testId,
    icon,
    title,
    buttonRef,
  } = props;
  // Плита наклонена (`skew`), но кликабельная область остаётся ПРЯМОУГОЛЬНОЙ:
  // трансформация живёт на внутреннем `span`, а не на `<button>`. Иначе в
  // WebView2 клик по краю наклонной плиты не попадает в цель (BUG-0058.6).
  const plate = variant !== "ghost";
  return (
    <button
      type="button"
      className={cx(plate ? styles.hit : styles.ghost)}
      ref={buttonRef}
      onClick={onClick}
      disabled={disabled}
      title={title}
      data-testid={testId}
    >
      {plate ? (
        <span
          className={cx(
            styles.plate,
            variant === "danger" && styles.danger,
            variant === "confirm" && styles.confirm,
            disabled && styles.plateDisabled,
          )}
        >
          {icon}
          <span className={cx(styles.buttonLabel)}>{children}</span>
        </span>
      ) : (
        <>
          {icon}
          <span className={cx(styles.ghostLabel)}>{children}</span>
        </>
      )}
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
        (tone === "warn" || tone === "danger") && styles.panelWarn,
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
      role={tone === "error" ? "alert" : undefined}
    >
      <div className={cx(styles.noteBody, action ? styles.noteWithAction : null)}>
        <div>
          {title ? <div className={cx(styles.noteTitle)}>{title}</div> : null}
          {children}
        </div>
        {action ? <div>{action}</div> : null}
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

/** Чип: статический (языки, доверие) или кнопка — только если это правда действие. */
export function Chip(props: {
  children: ReactNode;
  icon?: ReactNode;
  language?: boolean;
  /** Язык содержимого: подсказывает браузеру шрифт для CJK-названий. */
  lang?: string;
  onClick?: () => void;
  disabled?: boolean;
  testId?: string;
  title?: string;
}) {
  const { onClick, disabled, testId, icon, title, lang } = props;
  const className = cx(
    styles.chip,
    props.language && styles.chipLanguage,
    onClick && styles.chipButton,
  );
  if (!onClick) {
    return (
      <span className={className} data-testid={testId} title={title} lang={lang}>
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
      data-testid={testId}
      lang={lang}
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
