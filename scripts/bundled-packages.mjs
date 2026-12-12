// THIRD-PARTY-NOTICES (S-FUN-50): vite plugin that records which npm packages end up in a bundle.
// Shipped = bundled: the list comes from rolldown's chunk.modules, not from package.json.
// Written to node_modules/.cache/ostory-notices/<label>.json; read by scripts/third-party-notices.mjs.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

export const NOTICES_CACHE = join("node_modules", ".cache", "ostory-notices");

/** Hash of package-lock.json: stored in each list so a stale list is detected (C10-07). */
export const lockHash = (root) => createHash("sha256").update(readFileSync(join(root, "package-lock.json"))).digest("hex");

/** Package root (…/node_modules/name or …/node_modules/@scope/name) of a module id, or null. */
export function packageRoot(id) {
  const clean = String(id).replace(/^\0/, "").replace(/\?.*$/, "").replaceAll("\\", "/");
  const m = clean.match(/^(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//);
  return m ? m[1] : null;
}

export function bundledPackages(label) {
  return {
    name: "ostory-bundled-packages",
    generateBundle(_, bundle) {
      const root = process.cwd();
      const roots = new Set();
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== "chunk") continue;
        for (const id of Object.keys(chunk.modules)) {
          const r = packageRoot(id);
          if (r) roots.add(r);
        }
      }
      const packages = [...roots].map((dir) => {
        const p = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
        return { name: p.name, version: p.version, dir: relative(root, dir).replaceAll("\\", "/") };
      });
      const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0); // code-unit order, machine independent (C10-06)
      packages.sort((a, b) => cmp(a.name, b.name) || cmp(a.version, b.version) || cmp(a.dir, b.dir));
      mkdirSync(join(root, NOTICES_CACHE), { recursive: true });
      writeFileSync(join(root, NOTICES_CACHE, `${label}.json`), JSON.stringify({ label, lock: lockHash(root), packages }, null, 2) + "\n");
    },
  };
}
