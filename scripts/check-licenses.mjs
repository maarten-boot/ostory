#!/usr/bin/env node
// S-FUN-25 / T-SEC-05b: every installed npm package (from package-lock.json) has an MIT-compatible licence.
// No dependencies. Usage: node scripts/check-licenses.mjs   (run after `npm ci`)
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spdxAllowed } from "./spdx.mjs";

// Same policy as src-tauri/deny.toml [licenses].allow. Keep in sync. New licences only after S-SEC decision.
const ALLOW = new Set([
  "MIT", "MIT-0", "Apache-2.0", "Apache-2.0 WITH LLVM-exception", "BSD-2-Clause", "BSD-3-Clause",
  "ISC", "Zlib", "0BSD", "Unlicense", "CC0-1.0", "Unicode-3.0", "BSL-1.0",
  "MPL-2.0", // F-08 (lightningcss, build only), F-09 (crates)
]);
// Per-package overrides decided in DependencyReview.md: name -> reason.
const OVERRIDES = {
  argparse: "F-12 (PSF-2.0, used only by markdown-it CLI, not bundled), override-ok 2026-12-10",
  elkjs: "F-14 (EPL-2.0 OR GPL-3.0-or-later), installed with mermaid but NOT shipped: aliased to src/sandbox/elk-stub.ts, 2026-12-11",
  khroma: "F-15 (no licence field; license file is MIT), override-ok 2026-12-11",
  sax: "F-18 (BlueOak-1.0.0, via onml/wavedrom; only onml/parse.js uses it, not bundled), override-ok 2026-12-12",
};

const allowed = (expr) => spdxAllowed(expr, ALLOW);

const root = process.cwd();
const lock = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8"));
const bad = [];
let checked = 0;
for (const [path, meta] of Object.entries(lock.packages ?? {})) {
  if (!path) continue; // root project
  const pj = join(root, path, "package.json");
  if (!existsSync(pj)) { if (!meta.optional) bad.push(`${path}: not installed (run npm ci)`); continue; } // other-platform optional binaries
  const p = JSON.parse(readFileSync(pj, "utf8"));
  let lic = p.license ?? (Array.isArray(p.licenses) ? p.licenses.map((l) => l.type ?? l).join(" OR ") : undefined);
  if (typeof lic === "object" && lic) lic = lic.type;
  checked++;
  if (OVERRIDES[p.name]) continue;
  if (!lic || !allowed(String(lic))) bad.push(`${p.name}@${p.version}: ${lic ?? "(no licence)"}`);
}
if (bad.length) {
  console.error(`Licence check FAILED (${bad.length} of ${checked}):\n  ` + bad.join("\n  "));
  process.exit(1);
}
console.log(`Licence check ok: ${checked} installed npm packages, all MIT-compatible.`);
