#!/usr/bin/env node
// S-FUN-50: generate THIRD-PARTY-NOTICES.txt (repo root, shipped in the app bundle). No dependencies.
// Shipped = npm packages bundled by vite (lists from scripts/bundled-packages.mjs, so run `npm run build` first)
//         + crates compiled into the app: `cargo tree -e normal,no-proc-macro` for each release target (union).
// Usage: node scripts/third-party-notices.mjs           write THIRD-PARTY-NOTICES.txt
//        node scripts/third-party-notices.mjs --check   fail if the committed file is out of date (CI)
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { NOTICES_CACHE, lockHash } from "./bundled-packages.mjs";
import { cmp, detectLicences, hintIds, isLicenceFile, isNoticesFile, repoUrl, versionCmp } from "./notices-lib.mjs";
import { spdxChoose } from "./spdx.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "THIRD-PARTY-NOTICES.txt");
const CARGO_DIR = join(ROOT, "src-tauri");
const TEMPLATES = join(ROOT, "scripts", "licenses");
const TARGETS = ["x86_64-unknown-linux-gnu", "x86_64-pc-windows-msvc", "aarch64-apple-darwin", "x86_64-apple-darwin"];

// Same allow list as check-licenses.mjs / deny.toml. Order = preference when a package offers a choice (A OR B).
const ALLOW = [
  "MIT", "Apache-2.0", "Apache-2.0 WITH LLVM-exception", "BSD-2-Clause", "BSD-3-Clause", "ISC", "Zlib",
  "0BSD", "MIT-0", "Unlicense", "CC0-1.0", "Unicode-3.0", "BSL-1.0", "MPL-2.0",
];
// npm packages without a usable licence field (decided in DependencyReview.md).
const NPM_LICENCE_FIX = { khroma: "MIT" }; // F-15: no licence field; licence file is MIT
// Licences whose source must be pointed to (weak copyleft, file/module level).
const SOURCE_LICENCES = /^(MPL-2\.0|EPL-2\.0)/;
// Copyleft code or fonts inside a package that its metadata does not show (F-16, F-19, F-22): extra source pointers.
// Keyed by name@version (C10-08): a new version of these packages fails the generator until its embedded
// code is reviewed again (versions from the package's own notices file) and the entry is updated.
const EMBEDDED_NAMES = ["@hpcc-js/wasm-graphviz", "@d2lang/d2", "typst-assets", "libgit2-sys"];
const EMBEDDED = {
  "@hpcc-js/wasm-graphviz@1.32.1": [
    "Contains Graphviz 16.1.2 (EPL-2.0), compiled to WebAssembly, unmodified (F-16).",
    "Graphviz source: https://gitlab.com/graphviz/graphviz/-/tree/16.1.2",
  ],
  "@d2lang/d2@0.3.0": [
    "Contains D2 0.10.1 (MPL-2.0) and elk-go, a port of Eclipse Layout Kernel 0.12.0",
    "(EPL-2.0 OR GPL-3.0-or-later, used under EPL-2.0), compiled to WebAssembly, unmodified (F-19).",
    "D2 source: https://github.com/terrastruct/d2/tree/v0.10.1",
    "elk-go source: https://github.com/d2lang/elk-go",
  ],
  "typst-assets@0.15.1": [
    "Contains fonts, compiled into the app unmodified (F-22; licences in its NOTICE, section 5):",
    "New Computer Modern (GUST Font License; NewCM10-Regular GPL-3.0-or-later with Font Exception",
    "and Distribution Exception), Libertinus Serif (OFL-1.1), DejaVu Sans Mono (Bitstream Vera),",
    "Foxit PDF fonts (BSD-3-Clause, PDFium).",
    "New Computer Modern source: https://ctan.org/pkg/newcomputermodern",
    "Libertinus source: https://github.com/alerque/libertinus",
    "Font files as shipped: https://github.com/typst/typst-assets/tree/v0.15.1/files/fonts",
  ],
  "libgit2-sys@0.18.8+1.9.7": [
    "Contains libgit2 1.9.7 (GPL-2.0 with linking exception; bundled pcre2, xdiff, sha1dc, wildmatch,",
    "llhttp under their own licences, see its COPYING in section 4), compiled into the app unmodified (F-24).",
    "libgit2 source: https://github.com/libgit2/libgit2/tree/v1.9.7",
  ],
};
// Licence files of embedded code that the package's metadata does not name (F-24): added to its texts.
const EMBEDDED_TEXTS = {
  "libgit2-sys@0.18.8+1.9.7": ["libgit2/COPYING"],
};
// Copyright line for packages without a licence file and without authors in their metadata (C10-03).
// Taken from the upstream repository's licence file (checked 2026-12-12).
const COPYRIGHT = {
  "@tauri-apps/plugin-dialog": "Copyright (c) 2017 - Present Tauri Apps Contributors", // tauri-apps/plugins-workspace LICENSE_MIT
  "webview2-com": "Copyright (c) 2021 Bill Avery", // wravery/webview2-rs LICENSE
  "webview2-com-sys": "Copyright (c) 2021 Bill Avery",
  ...Object.fromEntries(["objc2-app-kit", "objc2-core-foundation", "objc2-foundation", "objc2-quartz-core",
    "objc2-uniform-type-identifiers", "objc2-web-kit"].map((n) => [n, "Copyright (c) Mads Marquart"])), // madsmtm/objc2 LICENSE-MIT.txt
};

const norm = (t) => t.replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").replace(/^\n+|\s+$/g, "");
const die = (msg) => { console.error(`third-party-notices: ${msg}`); process.exit(1); };

function rootFiles(dir) {
  return readdirSync(dir).filter((f) => statSync(join(dir, f)).isFile()).sort(cmp);
}

/**
 * Choose licences and the texts that go with them (C10-01): each licence file is classified by its
 * content (names only when the content is not recognised); an alternative with a text is preferred;
 * chosen licences without a text get the standard template.
 */
function licenceTexts(dir, expr, extraFile) {
  const all = rootFiles(dir);
  const names = all.filter(isLicenceFile);
  if (extraFile && !names.includes(extraFile)) names.push(extraFile);
  const files = names.map((f) => {
    const text = norm(readFileSync(join(dir, f), "utf8"));
    const found = detectLicences(text);
    const notice = /^notice/i.test(f);
    return { f, text, notice, ids: found.length ? found : hintIds(f), byContent: found.length > 0 };
  }).filter((x) => x.text);
  const has = (id) => files.some((x) => !x.notice && x.ids.includes(id));
  const chosen = spdxChoose(expr, new Set(ALLOW), (id) => (has(id) ? 0 : 100) + ALLOW.indexOf(id));
  if (!chosen) die(`${dir}: licence "${expr}" not allowed`);
  // Keep NOTICE files, texts of a chosen licence, and unclassified files (pointer/copyright files).
  const keep = files.filter((x) => x.notice || !x.ids.length || x.ids.some((id) => chosen.includes(id)));
  const missing = chosen.filter((id) => !has(id));
  const notices = all.filter(isNoticesFile).map((f) => ({ file: f, text: norm(readFileSync(join(dir, f), "utf8")) }));
  return { chosen, texts: keep.map((x) => x.text), missing, notices };
}

/** Standard text for a crate/package that ships no licence file: scripts/licenses/<id>.txt, {{COPYRIGHT}} filled in. */
function template(id, name, authors) {
  const f = join(TEMPLATES, `${id.replace(/ WITH .*/, "")}.txt`);
  if (!existsSync(f)) die(`${name}: no ${id} text in the package and no template ${relative(ROOT, f)}`);
  let text = readFileSync(f, "utf8");
  if (text.includes("{{COPYRIGHT}}")) {
    const who = COPYRIGHT[name] ?? (authors?.length ? `Copyright (c) ${authors.map((a) => a.replace(/\s*<[^>]*>/, "")).join(", ")}` : null);
    if (!who) die(`${name}: no ${id} text in the package, no authors: add its copyright line to COPYRIGHT`);
    text = text.replaceAll("{{COPYRIGHT}}", who);
  }
  return norm(text);
}

// ---- npm ----
function npmPackages() {
  const seen = new Map();
  for (const label of ["main", "sandbox"]) {
    const f = join(ROOT, NOTICES_CACHE, `${label}.json`);
    if (!existsSync(f)) die(`${relative(ROOT, f)} missing: run \`npm run build\` first`);
    const list = JSON.parse(readFileSync(f, "utf8"));
    if (list.lock !== lockHash(ROOT)) die(`${relative(ROOT, f)} is from another package-lock.json: run \`npm run build\` first`);
    for (const p of list.packages) {
      const key = `${p.name}@${p.version}`;
      if (seen.has(key)) continue;
      const dir = join(ROOT, p.dir);
      const pj = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
      let lic = pj.license ?? (Array.isArray(pj.licenses) ? pj.licenses.map((l) => l.type ?? l).join(" OR ") : undefined);
      if (typeof lic === "object" && lic) lic = lic.type;
      lic = NPM_LICENCE_FIX[p.name] ?? lic;
      if (!lic) die(`${key}: no licence field`);
      const t = licenceTexts(dir, String(lic), null);
      const author = typeof pj.author === "string" ? pj.author : pj.author?.name;
      const texts = [...t.texts, ...t.missing.map((id) => template(id, p.name, author ? [author] : []))];
      seen.set(key, { kind: "npm", name: p.name, version: p.version, licence: String(lic), ...t, texts,
        repo: repoUrl(pj.repository) || `https://www.npmjs.com/package/${p.name}/v/${p.version}` });
    }
  }
  return [...seen.values()];
}

// ---- crates ----
function cargo(args) {
  return execFileSync("cargo", args, { cwd: CARGO_DIR, encoding: "utf8", maxBuffer: 256 << 20, stdio: ["ignore", "pipe", "inherit"] });
}
function crates() {
  const meta = JSON.parse(cargo(["metadata", "--locked", "--format-version", "1"]));
  const byKey = new Map(meta.packages.map((p) => [`${p.name}@${p.version}`, p]));
  const own = new Set(meta.workspace_members.map((id) => meta.packages.find((p) => p.id === id)).map((p) => `${p.name}@${p.version}`));
  const shipped = new Map(); // key -> targets
  for (const target of TARGETS) {
    const out = cargo(["tree", "--locked", "-e", "normal,no-proc-macro", "--target", target, "--prefix", "none", "--format", "{p}"]);
    for (const line of out.split("\n")) {
      const m = line.match(/^(\S+) v(\S+)/);
      if (!m) continue;
      const key = `${m[1]}@${m[2]}`;
      if (own.has(key)) continue; // this app (C10-04: git/registry crates with a "(source)" suffix stay)
      if (!shipped.has(key)) shipped.set(key, new Set());
      shipped.get(key).add(target);
    }
  }
  return [...shipped.keys()].map((key) => {
    const p = byKey.get(key);
    if (!p) die(`${key}: not in cargo metadata`);
    if (!p.license) die(`${key}: no licence field`);
    const dir = dirname(p.manifest_path);
    const licence = p.license.replace(/\s*\/\s*/g, " OR "); // old Cargo form "A/B" = A OR B
    const t = licenceTexts(dir, licence, p.license_file ?? null);
    const embedded = (EMBEDDED_TEXTS[key] ?? []).map((f) => norm(readFileSync(join(dir, f), "utf8")));
    const texts = [...t.texts, ...t.missing.map((id) => template(id, p.name, p.authors)), ...embedded];
    return { kind: "crate", name: p.name, version: p.version, licence, ...t, texts,
      repo: p.repository ? repoUrl(p.repository) : `https://crates.io/crates/${p.name}/${p.version}`,
      targets: [...shipped.get(key)] };
  });
}

// ---- output ----
const byName = (a, b) => cmp(a.name, b.name) || versionCmp(a.version, b.version);
const label = (p) => `${p.name} ${p.version}`;

function render(npm, rs) {
  const version = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version;
  const all = [...npm, ...rs];
  const L = [];
  const rule = (c = "=") => L.push(c.repeat(78));
  const heading = (t) => { L.push(""); rule(); L.push(t); rule(); L.push(""); };
  L.push(`Ost-ory ${version}: third-party notices`, "");
  L.push("Ost-ory is MIT licensed. It contains the third-party software listed below, each under its own");
  L.push("licence. Where a package offers a choice (A OR B), the licence it is used under is given.");
  L.push("Generated by scripts/third-party-notices.mjs from the bundled npm packages and the crates compiled");
  L.push(`for ${TARGETS.slice(0, 2).join(", ")},`, `${TARGETS.slice(2).join(", ")}. Do not edit by hand.`);
  L.push("", "The Linux AppImage also contains system libraries (WebKitGTK, GTK, GLib, …, mostly LGPL) from the");
  L.push("build machine; their notices are in usr/share/doc/ost-ory/THIRD-PARTY-NOTICES-APPIMAGE.txt inside the");
  L.push("AppImage and next to it on the release page.");

  const table = (title, list, extra) => {
    heading(`${title} (${list.length})`);
    for (const p of list) {
      const used = p.chosen.join(" AND ") === p.licence ? p.licence : `${p.licence}; used under ${p.chosen.join(" AND ")}`;
      L.push(`${label(p)}  [${used}]${extra ? extra(p) : ""}`, `    ${p.repo}`);
    }
  };
  table("1. npm packages bundled in the app", npm);
  const short = { "x86_64-unknown-linux-gnu": "linux", "x86_64-pc-windows-msvc": "windows", "aarch64-apple-darwin": "macos-arm64", "x86_64-apple-darwin": "macos-x64" };
  table("2. Rust crates compiled into the app", rs, (p) => (p.targets.length === TARGETS.length ? "" : `  (${p.targets.map((t) => short[t]).join(", ")} only)`));

  heading("3. Source code of MPL-2.0 / EPL-2.0 / GPL components");
  L.push("These components are distributed unmodified. Their source code is available at:", "");
  for (const p of all) {
    const emb = EMBEDDED[`${p.name}@${p.version}`];
    if (!p.chosen.some((id) => SOURCE_LICENCES.test(id)) && !emb) continue;
    L.push(`${label(p)}  [${p.chosen.join(" AND ")}]`);
    L.push(`    ${p.kind === "crate" ? `https://crates.io/crates/${p.name}/${p.version}` : `https://www.npmjs.com/package/${p.name}/v/${p.version}`}`);
    if (p.repo && !p.repo.includes("crates.io/") && !p.repo.includes("npmjs.com/")) L.push(`    ${p.repo}`);
    for (const line of emb ?? []) L.push(`    ${line}`);
  }

  heading("4. Licence texts");
  L.push("Identical texts are given once, with the packages that use them.");
  const groups = new Map();
  for (const p of all) for (const t of p.texts) {
    if (!groups.has(t)) groups.set(t, []);
    if (!groups.get(t).includes(p)) groups.get(t).push(p);
  }
  const sorted = [...groups.entries()].map(([text, ps]) => [text, ps.sort(byName)]).sort((a, b) => byName(a[1][0], b[1][0]) || cmp(a[0], b[0]));
  sorted.forEach(([text, ps], i) => {
    L.push("");
    rule("-");
    L.push(`4.${i + 1}  Used by: ${ps.map(label).join(", ")}`.replace(/(.{1,78})(\s|$)/g, "$1\n").trimEnd());
    rule("-");
    L.push("", text);
  });

  heading("5. Third-party notices shipped inside packages (reproduced unchanged)");
  for (const p of all) for (const n of p.notices) {
    L.push("");
    rule("-");
    L.push(`${label(p)}: ${n.file}`);
    rule("-");
    L.push("", n.text);
  }
  return L.join("\n").replace(/[ \t]+$/gm, "") + "\n";
}

const npm = npmPackages().sort(byName);
const rs = crates().sort(byName);
for (const p of [...npm, ...rs]) {
  if (!p.texts.length) die(`${label(p)}: no licence text`);
  if (EMBEDDED_NAMES.includes(p.name) && !EMBEDDED[`${p.name}@${p.version}`])
    die(`${label(p)}: new version of a package with embedded copyleft code: review its notices, update EMBEDDED (F-16/F-19/F-22)`);
}
const text = render(npm, rs);
const summary = `${npm.length} npm packages, ${rs.length} crates, ${(text.length / 1024).toFixed(0)} KiB`;
if (process.argv.includes("--check")) {
  const old = existsSync(OUT) ? readFileSync(OUT, "utf8") : "";
  if (old !== text) die(`THIRD-PARTY-NOTICES.txt is out of date (${summary}): run \`make notices\` and commit it`);
  console.log(`THIRD-PARTY-NOTICES.txt up to date: ${summary}`);
} else {
  writeFileSync(OUT, text);
  console.log(`Wrote THIRD-PARTY-NOTICES.txt: ${summary}`);
}
