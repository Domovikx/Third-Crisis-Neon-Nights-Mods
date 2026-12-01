import type { InstallerPlatform } from "@/core/types";

import { createMockPlatform } from "./mock";
import { isTauri, tauriPlatform } from "./tauri";

/**
 * Параметры мока из адреса (`npm run dev` + `?installed=1`): так состояния
 * проверяются в браузере без правки кода — `found=0`, `payload=0`,
 * `installed=1`, `version=unknown`.
 */
function optionsFromUrl() {
  if (typeof location === "undefined") return {};
  const query = new URLSearchParams(location.search);
  return {
    found: query.get("found") !== "0",
    installed: query.get("installed") === "1",
    payloadExists: query.get("payload") !== "0",
    installedVersion: query.get("version") === "unknown" ? null : undefined,
  };
}

/** В окне Tauri — настоящий бэкенд, в браузере — мок (только для разработки). */
export function createPlatform(): InstallerPlatform {
  return isTauri() ? tauriPlatform : createMockPlatform(optionsFromUrl());
}

export { isTauri };
