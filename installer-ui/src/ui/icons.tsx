/**
 * Иконки интерфейса — один модуль на всё приложение (SVG в компонентах экранов
 * не держим). Все рисуются `currentColor`, размер — проп `size` (по умолчанию
 * 16), поэтому под каждый кегль копию не делаем. Флаги языков — не иконки:
 * они остаются `<img src="/flags/…">`.
 */
import type { ReactNode } from "react";

type IconProps = { size?: number };

function Icon(props: { size?: number; children: ReactNode; viewBox?: string }) {
  const { size = 16, children, viewBox = "0 0 24 24" } = props;
  return (
    <svg
      width={size}
      height={size}
      viewBox={viewBox}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export function PlayIcon(props: IconProps) {
  return (
    <Icon size={props.size}>
      <path d="M8 5.5v13l11-6.5-11-6.5Z" fill="currentColor" stroke="none" />
    </Icon>
  );
}

export function FolderIcon(props: IconProps) {
  return (
    <Icon size={props.size}>
      <path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h4l2 2.5h9A1.5 1.5 0 0 1 21 10v7.5A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5v-10Z" />
    </Icon>
  );
}

export function ShieldIcon(props: IconProps) {
  return (
    <Icon size={props.size}>
      <path d="M12 3.5 19 6v6c0 4.2-2.9 7.4-7 8.5-4.1-1.1-7-4.3-7-8.5V6l7-2.5Z" />
      <path d="m9 12 2 2 4-4" />
    </Icon>
  );
}

export function CopyIcon(props: IconProps) {
  return (
    <Icon size={props.size}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M15 6.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h.5" />
    </Icon>
  );
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <Icon size={props.size}>
      <path d="m6 9.5 6 6 6-6" />
    </Icon>
  );
}

export function ExternalIcon(props: IconProps) {
  return (
    <Icon size={props.size}>
      <path d="M14 4h6v6" />
      <path d="M20 4 11 13" />
      <path d="M18.5 14.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7.5a2 2 0 0 1 2-2h3.5" />
    </Icon>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <Icon size={props.size}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </Icon>
  );
}

export function WarningIcon(props: IconProps) {
  return (
    <Icon size={props.size}>
      <path d="M12 4.5 21 19H3l9-14.5Z" />
      <path d="M12 10v4" />
      <path d="M12 16.6v.1" />
    </Icon>
  );
}

export function InfoIcon(props: IconProps) {
  return (
    <Icon size={props.size}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5" />
      <path d="M12 8.2v.1" />
    </Icon>
  );
}

export function HeartIcon(props: IconProps) {
  return (
    <Icon size={props.size}>
      <path d="M12 19s-7-4.2-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 4.8-7 9-7 9Z" />
    </Icon>
  );
}

export function ChevronLeftIcon(props: IconProps) {
  return (
    <Icon size={props.size}>
      <path d="m14 6-6 6 6 6" />
    </Icon>
  );
}
