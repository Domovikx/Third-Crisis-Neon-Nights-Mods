/**
 * Размеры ассетов последнего релиза — чтобы человек видел, сколько качает, до
 * клика. Источник — GitHub API без токена; сеть недоступна — размер просто не
 * показываем, страница работает как раньше.
 */
const RELEASE_API =
  "https://api.github.com/repos/Domovikx/Third-Crisis-Neon-Nights-Mods/releases/latest";

export type AssetSizes = Record<string, number>;

/**
 * Размер портативного менеджера последнего выпуска. Показывается, только если
 * GitHub API недоступен (офлайн, лимит запросов): иначе цифру даёт релиз.
 * Обновлять вместе с `SITE_VERSION`, иначе при офлайне страница соврёт.
 */
const MANAGER_FALLBACK_BYTES = 6_424_576;

let cache: Promise<AssetSizes> | null = null;

export const fetchAssetSizes = (): Promise<AssetSizes> => {
  cache ??= fetch(RELEASE_API, { headers: { accept: "application/vnd.github+json" } })
    .then(async (resp) => {
      if (!resp.ok) return {};
      const data = (await resp.json()) as { assets?: Array<{ name: string; size: number }> };
      return Object.fromEntries((data.assets ?? []).map((a) => [a.name, a.size]));
    })
    .catch(() => ({}));
  return cache;
};

/** Имя менеджера/архива в релизе → размер в байтах. */
export const assetSize = (sizes: AssetSizes, kind: "manager" | "archive"): number | undefined => {
  const entry = Object.entries(sizes).find(([name]) =>
    kind === "manager" ? /manager.*\.exe$/i.test(name) : /manual\.7z$/i.test(name),
  );
  if (entry) return entry[1];
  return kind === "manager" ? MANAGER_FALLBACK_BYTES : undefined;
};

/** Байты → «6.3 MB» (десятичная точка по языку страницы). */
export const formatSize = (bytes: number | undefined, lang: string): string | null => {
  if (!bytes || bytes <= 0) return null;
  const mb = bytes / 1_048_576;
  return `${new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(mb)} MB`;
};
