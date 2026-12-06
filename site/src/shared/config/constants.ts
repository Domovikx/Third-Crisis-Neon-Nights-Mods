import { SITE } from "./site.generated";

/** Ключи localStorage сайта. */
export const STORAGE_KEYS = {
  lang: "tcnn-lang",
} as const;

/** Внешние ссылки: только существующее (Nexus вернём после публикации страницы). */
export const LINKS = {
  github: "https://github.com/Domovikx/Third-Crisis-Neon-Nights-Mods",
  issues: "https://github.com/Domovikx/Third-Crisis-Neon-Nights-Mods/issues",
  releases: "https://github.com/Domovikx/Third-Crisis-Neon-Nights-Mods/releases",
  steam: "https://store.steampowered.com/app/3400350/Third_Crisis_Neon_Nights/",
  steamGuide: "https://steamcommunity.com/sharedfiles/filedetails/?id=3849962976",
  boosty: "https://boosty.to/domovikx",
  patreon: "https://www.patreon.com/c/domovikx",
} as const;

/**
 * Прямые ссылки на ассеты последнего релиза: клик скачивает файл, а не
 * открывает страницу со списком. Оба ассета собирает `npm run package`
 * (проверяется `site/e2e/page.spec.ts`).
 */
export const downloadUrl = (kind: "manager" | "full"): string => {
  const tag = `v${SITE.version}`;
  const asset =
    kind === "manager"
      ? `NeonTranslatorDX-Manager-v${SITE.version}.exe`
      : `NeonTranslatorDX-Full-v${SITE.version}.7z`;
  return `${LINKS.github}/releases/download/${tag}/${asset}`;
};

/** Каталог мода и лоадер — для секции установки. */
export const MOD = {
  loader: "dwmapi.dll",
  folder: "mods/NeonTranslatorDX/",
} as const;
