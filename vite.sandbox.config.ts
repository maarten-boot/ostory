// Build of the sandboxed diagram renderer (S-FUN-26): one classic script public/sandbox/diagram.js.
// Not a module and no lazy chunks: the opaque-origin frame cannot load modules without CORS headers.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { bundledPackages } from "./scripts/bundled-packages.mjs";

export default defineConfig({
  publicDir: false,
  plugins: [
    bundledPackages("sandbox"), // S-FUN-50: bundled npm list for THIRD-PARTY-NOTICES
    {
      // F-14 guard: fail the build if any elkjs file ends up in the bundle (e.g. a new import path in Mermaid).
      name: "ostory-no-elkjs",
      generateBundle(_, bundle) {
        for (const chunk of Object.values(bundle)) {
          const ids = chunk.type === "chunk" ? Object.keys(chunk.modules) : [];
          const bad = ids.filter((id) => /[\\/]node_modules[\\/]elkjs[\\/]/.test(id));
          if (bad.length) this.error(`elkjs must not be bundled (F-14): ${bad.join(", ")}`);
        }
      },
    },
  ],
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  resolve: {
    // F-14: elkjs not shipped.
    alias: { "elkjs/lib/elk.bundled.js": fileURLToPath(new URL("src/sandbox/elk-stub.ts", import.meta.url)) },
  },
  build: {
    outDir: "public/sandbox",
    emptyOutDir: false,
    copyPublicDir: false,
    sourcemap: false,
    chunkSizeWarningLimit: 12000, // D2 (S-FUN-49): WASM inline, 5.4 MB
    lib: { entry: "src/sandbox/diagram-frame.ts", formats: ["iife"], name: "OstoryDiagram", fileName: () => "diagram.js" },
    rolldownOptions: { output: { inlineDynamicImports: true } },
  },
});
