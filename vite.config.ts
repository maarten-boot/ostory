import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { bundledPackages } from "./scripts/bundled-packages.mjs";

export default defineConfig({
  plugins: [svelte(), bundledPackages("main")], // S-FUN-50: bundled npm list for THIRD-PARTY-NOTICES
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  // Desktop app loads the bundle from disk; 1 MB still flags a real jump (e.g. Mermaid in the main bundle).
  build: { chunkSizeWarningLimit: 1000 },
  test: { include: ["src/**/*.test.ts", "scripts/**/*.test.mjs"] },
});
