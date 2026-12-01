import { defineConfig } from "@playwright/test";

/** base из vite.config.ts (GitHub Pages project site). */
const BASE = "/Third-Crisis-Neon-Nights-Mods/";

export default defineConfig({
  testDir: "./e2e",
  workers: 2,
  retries: 0,
  reporter: "list",
  timeout: 30_000,
  use: {
    baseURL: `http://localhost:4181${BASE}`,
    channel: "chrome",
    viewport: { width: 1280, height: 800 },
    locale: "en-US",
  },
  webServer: {
    command: "npm run build && npm run preview -- --port 4181 --strictPort",
    url: `http://localhost:4181${BASE}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
