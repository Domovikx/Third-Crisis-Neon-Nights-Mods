import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import stylex from "@stylexjs/unplugin";
import { defineConfig } from "vite";

export default defineConfig({
  // GitHub Pages project site; локально `npm run dev` тоже работает.
  base: "/Third-Crisis-Neon-Nights-Mods/",
  plugins: [react(), stylex.vite({ useCSSLayers: true })],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
