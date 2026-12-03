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

/** Каталог мода и лоадер — для секции установки. */
export const MOD = {
  loader: "dwmapi.dll",
  folder: "mods/NeonTranslatorDX/",
} as const;
