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
import { NOTICES_CACHE } from "./bundled-packages.mjs";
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
// Copyleft code inside a package that its metadata does not show (F-16, F-19): extra source pointers.
const EMBEDDED = {
  "@hpcc-js/wasm-graphviz": [
    "Contains Graphviz (EPL-2.0), compiled to WebAssembly, unmodified (F-16).",
    "Graphviz source: https://gitlab.com/graphviz/graphviz",
    "(Graphviz version: see the package's notices in part 5.)",
  ],
  "@d2lang/d2": [
    "Contains D2 (MPL-2.0) and elk-go (EPL-2.0 OR GPL-3.0-or-later, used under EPL-2.0),",
    "compiled to WebAssembly, unmodified (F-19).",
    "elk-go source: https://github.com/d2lang/elk-go",
  ],
};

// Licence/notice files in a package root. Third-party notices files are collected separately.
const LICENCE_FILE = /licen[cs]e|copying|^notice|^copyright/i;
const NOTICES_FILE = /third[-_ ]?party[-_ ]?notices/i;
const NOT_TEXT = /\.(rs|[cm]?js|ts|json|html?|toml|ya?ml|py|sh|png|svg)$/i;
// File-name hints: a file named for one licence is dropped when the package is used under another.
const HINTS = [
  [/apache/i, (id) => id.startsWith("Apache-2.0")], [/unlicense/i, (id) => id === "Unlicense"],
  [/mit/i, (id) => id === "MIT" || id === "MIT-0"], [/bsd/i, (id) => id.startsWith("BSD-")],
  [/zlib/i, (id) => id === "Zlib"], [/mpl|mozilla/i, (id) => id === "MPL-2.0"], [/cc0/i, (id) => id === "CC0-1.0"],
  [/isc/i, (id) => id === "ISC"], [/boost|bsl/i, (id) => id === "BSL-1.0"], [/unicode/i, (id) => id === "Unicode-3.0"],
];
const hintOf = (file) => HINTS.find(([re]) => re.test(file.replace(/^licen[cs]e/i, "")));

const norm = (t) => t.replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").replace(/^\n+|\s+$/g, "");
const die = (msg) => { console.error(`third-party-notices: ${msg}`); process.exit(1); };

function rootFiles(dir) {
  return readdirSync(dir).filter((f) => !NOT_TEXT.test(f) && statSync(join(dir, f)).isFile()).sort();
}

/** Choose licences (preferring ones the package ships a file for) and the files that go with them. */
function licenceTexts(dir, expr, extraFile) {
  const all = rootFiles(dir);
  const files = all.filter((f) => LICENCE_FILE.test(f) && !NOTICES_FILE.test(f));
  if (extraFile && !files.includes(extraFile)) files.push(extraFile);
  const generic = files.some((f) => !/^notice/i.test(f) && !hintOf(f));
  const has = (id) => generic || files.some((f) => hintOf(f)?.[1](id));
  const chosen = spdxChoose(expr, new Set(ALLOW), (id) => (has(id) ? 0 : 100) + ALLOW.indexOf(id));
  if (!chosen) die(`${dir}: licence "${expr}" not allowed`);
  const keep = files.filter((f) => { const h = hintOf(f); return !h || /^notice/i.test(f) || chosen.some(h[1]); });
  const texts = keep.map((f) => norm(readFileSync(join(dir, f), "utf8"))).filter(Boolean);
  const missing = chosen.filter((id) => !has(id));
  const notices = all.filter((f) => NOTICES_FILE.test(f)).map((f) => ({ file: f, text: norm(readFileSync(join(dir, f), "utf8")) }));
  return { chosen, texts, missing, notices };
}

/** Standard text for a crate/package that ships no licence file: scripts/licenses/<id>.txt, {{COPYRIGHT}} filled in. */
function template(id, name, authors) {
  const f = join(TEMPLATES, `${id.replace(/ WITH .*/, "")}.txt`);
  if (!existsSync(f)) die(`${name}: no licence file in the package and no template ${relative(ROOT, f)}`);
  const who = authors?.length ? authors.map((a) => a.replace(/\s*<[^>]*>/, "")).join(", ") : `the ${name} authors`;
  return norm(readFileSync(f, "utf8").replaceAll("{{COPYRIGHT}}", `Copyright (c) ${who}`));
}

const repoUrl = (r) => {
  const u = typeof r === "string" ? r : r?.url;
  if (!u) return "";
  return u.replace(/^git\+/, "").replace(/\.git$/, "").replace(/^git:\/\//, "https://").replace(/^github:/, "https://github.com/");
};

// ---- npm ----
function npmPackages() {
  const seen = new Map();
  for (const label of ["main", "sandbox"]) {
    const f = join(ROOT, NOTICES_CACHE, `${label}.json`);
  if (!existsSync(f)) die(`${relative(ROOT, f)} missing: run \`npm run build\` first`);
    for (const p of JSON.parse(readFileSync(f, "utf8")).packages) {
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
      const texts = t.texts.length ? t.texts : t.chosen.map((id) => template(id, p.name, author ? [author] : []));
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
  const shipped = new Map(); // key -> targets
  for (const target of TARGETS) {
    const out = cargo(["tree", "--locked", "-e", "normal,no-proc-macro", "--target", target, "--prefix", "none", "--format", "{p}"]);
    for (const line of out.split("\n")) {
      const m = line.match(/^(\S+) v(\S+)( \((?!\*\))[^)]*\))?/);
      if (!m || m[3]) continue; // path crates = this app
      const key = `${m[1]}@${m[2]}`;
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
    const texts = [...t.texts, ...t.missing.map((id) => template(id, p.name, p.authors))];
    return { kind: "crate", name: p.name, version: p.version, licence, ...t, texts,
      repo: p.repository ? repoUrl(p.repository) : `https://crates.io/crates/${p.name}/${p.version}`,
      targets: [...shipped.get(key)] };
  });
}

// ---- output ----
const byName = (a, b) => a.name.localeCompare(b.name, "en") || a.version.localeCompare(b.version, "en", { numeric: true });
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

  heading("3. Source code of MPL-2.0 / EPL-2.0 components");
  L.push("These components are distributed unmodified. Their source code is available at:", "");
  for (const p of all) {
    if (!p.chosen.some((id) => SOURCE_LICENCES.test(id)) && !EMBEDDED[p.name]) continue;
    L.push(`${label(p)}  [${p.chosen.join(" AND ")}]`);
    L.push(`    ${p.kind === "crate" ? `https://crates.io/crates/${p.name}/${p.version}` : `https://www.npmjs.com/package/${p.name}/v/${p.version}`}`);
    if (p.repo && !p.repo.includes("crates.io/") && !p.repo.includes("npmjs.com/")) L.push(`    ${p.repo}`);
    for (const line of EMBEDDED[p.name] ?? []) L.push(`    ${line}`);
  }

  heading("4. Licence texts");
  L.push("Identical texts are given once, with the packages that use them.");
  const groups = new Map();
  for (const p of all) for (const t of p.texts) {
    if (!groups.has(t)) groups.set(t, []);
    if (!groups.get(t).includes(p)) groups.get(t).push(p);
  }
  const sorted = [...groups.entries()].map(([text, ps]) => [text, ps.sort(byName)]).sort((a, b) => byName(a[1][0], b[1][0]) || a[0].localeCompare(b[0], "en"));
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
for (const p of [...npm, ...rs]) if (!p.texts.length) die(`${label(p)}: no licence text`);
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
