import type { ReactElement } from "react";

type IconProps = { size?: number };

const base = (size: number) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
});

export const SteamIcon = ({ size = 18 }: IconProps): ReactElement => (
  <svg {...base(size)} fill="currentColor" stroke="none">
    <path d="M12 2a10 10 0 0 0-9.96 9.16l5.36 2.22a2.83 2.83 0 0 1 1.6-.49h.14l2.38-3.45v-.05a3.78 3.78 0 1 1 3.78 3.78h-.09l-3.4 2.43v.13a2.84 2.84 0 0 1-5.63.53L2.4 14.6A10 10 0 1 0 12 2Zm-4.1 15.2-1.23-.51a2.13 2.13 0 0 0 3.9-.47 2.13 2.13 0 0 0-2.8-2.28l1.27.53a1.57 1.57 0 1 1-1.14 2.73Zm9.32-7.47a2.52 2.52 0 1 0-2.52-2.52 2.52 2.52 0 0 0 2.52 2.52Zm0-4.41a1.89 1.89 0 1 1-1.89 1.89 1.89 1.89 0 0 1 1.89-1.89Z" />
  </svg>
);

export const GitHubIcon = ({ size = 18 }: IconProps): ReactElement => (
  <svg {...base(size)} fill="currentColor" stroke="none">
    <path d="M12 .5a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.5-1.4-1.3-1.8-1.3-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.6 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .5Z" />
  </svg>
);

export const HeartIcon = ({ size = 18 }: IconProps): ReactElement => (
  <svg {...base(size)}>
    <path d="M20.8 5.6a5.2 5.2 0 0 0-7.4 0L12 7l-1.4-1.4a5.2 5.2 0 1 0-7.4 7.4L12 21l8.8-8a5.2 5.2 0 0 0 0-7.4Z" />
  </svg>
);

export const WarningIcon = ({ size = 18 }: IconProps): ReactElement => (
  <svg {...base(size)}>
    <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
    <path d="M12 9v4" />
    <path d="M12 17h.01" />
  </svg>
);

export const DownloadIcon = ({ size = 18 }: IconProps): ReactElement => (
  <svg {...base(size)}>
    <path d="M12 3v12" />
    <path d="m7 10 5 5 5-5" />
    <path d="M4 21h16" />
  </svg>
);

export const GlobeIcon = ({ size = 18 }: IconProps): ReactElement => (
  <svg {...base(size)}>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18" />
    <path d="M12 3a15 15 0 0 1 0 18a15 15 0 0 1 0-18Z" />
  </svg>
);
