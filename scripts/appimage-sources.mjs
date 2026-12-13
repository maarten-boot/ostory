#!/usr/bin/env node
// S-FUN-53 / F-20 / C11-16: source package for the system libraries in the Linux AppImage. The LGPL/GPL
// require the corresponding source with object-code distribution; offering it from the same place as the
// AppImage (the same GitHub release) meets that. Runs after appimage-notices.mjs (`make release`) on the
// build machine: reads the "source:" lines of the notices copy next to the AppImage, downloads each Debian
// source package of exactly that version with `apt-get source --download-only` into a private apt state
// (deb-src entries derived from the machine's apt sources; no root, system unchanged) and writes
// <AppImage name>.sources.tar (.dsc + orig/debian tarballs, SHA256SUMS, README) next to the AppImage.
// Downloads are kept in src-tauri/target/appimage-sources/ and reused. No dependencies.
// Usage: node scripts/appimage-sources.mjs [path/to/App.AppImage]
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { userInfo } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { debSrcSources, DSC_NAME, dscFiles, noEpoch, noticeSources } from "./appimage-lib.mjs";
import { currentAppImage, Fail, sourcesName } from "./appimage-notices.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUNDLE = join(ROOT, "src-tauri", "target", "release", "bundle", "appimage");
const STATE = join(ROOT, "src-tauri", "target", "appimage-sources");
const GITHUB_LIMIT = 2 * 1024 ** 3; // release asset size limit
const die = (msg) => { throw new Fail(msg); };

function apt(cmd, args, opts = {}) {
  const o = [
    "-o", "Dir::Etc::SourceList=/dev/null", "-o", `Dir::Etc::SourceParts=${join(STATE, "sources.list.d")}`,
    "-o", `Dir::State::Lists=${join(STATE, "lists")}`, "-o", `Dir::Cache=${join(STATE, "cache")}`,
    "-o", "Debug::NoLocking=1", "-o", `APT::Sandbox::User=${userInfo().username}`, "-o", "Acquire::Languages=none",
  ];
  return execFileSync(cmd, [...o, ...args], { encoding: "utf8", maxBuffer: 64 << 20, ...opts });
}

function main() {
  const appimage = process.argv[2] ? resolve(process.argv[2]) : currentAppImage(BUNDLE);
  if (!appimage) return console.log("appimage-sources: no AppImage built, nothing to do");
  const notices = appimage.replace(/\.AppImage$/, ".THIRD-PARTY-NOTICES-APPIMAGE.txt");
  if (!existsSync(notices)) die(`${notices} missing: run scripts/appimage-notices.mjs first`);
  const wanted = noticeSources(readFileSync(notices, "utf8"));
  if (!wanted.length) die("no source packages in the notices");

  // private apt state with deb-src entries (system sources untouched)
  const dl = join(STATE, "files");
  for (const d of ["sources.list.d", "lists/partial", "cache/archives/partial", "files"]) mkdirSync(join(STATE, d), { recursive: true });
  const sys = [["sources.list", "/etc/apt/sources.list"], ...(existsSync("/etc/apt/sources.list.d")
    ? readdirSync("/etc/apt/sources.list.d").map((f) => [f, join("/etc/apt/sources.list.d", f)]) : [])]
    .filter(([, p]) => existsSync(p) && statSync(p).isFile()).map(([n, p]) => [n === "sources.list" ? "sources.list.list" : n, readFileSync(p, "utf8")]);
  const src = debSrcSources(sys);
  if (!src.length) die("no apt sources found to derive deb-src entries from");
  rmSync(join(STATE, "sources.list.d"), { recursive: true, force: true });
  mkdirSync(join(STATE, "sources.list.d"));
  for (const [n, t] of src) writeFileSync(join(STATE, "sources.list.d", n), t);
  let updateFailed = false;
  try { apt("apt-get", ["update", "-qq"], { stdio: ["ignore", "ignore", "pipe"] }); }
  catch (e) { updateFailed = true; console.warn(`appimage-sources: apt-get update reported problems (repositories without sources are expected):\n${(e.stderr ?? "").toString().trim().split("\n").slice(0, 10).join("\n")}`); }

  // download each source package of exactly this version (kept for later runs)
  const missing = [], files = [];
  let lastError = "";
  const download = (s, ver) => {
    try { apt("apt-get", ["source", "--download-only", "-qq", `${s}=${ver}`], { cwd: dl, stdio: ["ignore", "ignore", "pipe"] }); return true; }
    catch (e) { lastError = (e.stderr ?? "").toString().trim().split("\n").slice(-3).join("\n"); return false; }
  };
  for (const { src: s, ver } of wanted) {
    const dsc = `${s}_${noEpoch(ver)}.dsc`;
    if (!DSC_NAME.test(dsc)) die(`unexpected source package name or version: ${s} ${ver}`);
    if (!existsSync(join(dl, dsc)) && !download(s, ver)) { missing.push(`${s}=${ver}`); continue; }
    if (!existsSync(join(dl, dsc))) { missing.push(`${s}=${ver}`); continue; }
    let list = dscFiles(dsc, readFileSync(join(dl, dsc), "utf8"));
    // C12-05: an interrupted earlier download leaves the .dsc without its tarballs: fetch once more
    if (list.some((f) => !existsSync(join(dl, f)))) {
      lastError = "";
      download(s, ver);
      list = dscFiles(dsc, readFileSync(join(dl, dsc), "utf8"));
    }
    const absent = list.filter((f) => !existsSync(join(dl, f)));
    if (absent.length) die(`${dsc}: files missing after download: ${absent.join(", ")}${lastError ? `\napt-get: ${lastError}` : ""}\n(the version must be in this machine's apt sources: run on the machine that built the AppImage)`);
    files.push(...list);
  }
  if (missing.length) {
    // C12-09: name the likely cause
    const why = updateFailed
      ? "apt-get update failed (no network or repository problem?) — see the warning above"
      : "version superseded in the archive? update the build machine and rebuild";
    die(`source packages not downloadable (${why}):\n  ${missing.join("\n  ")}`);
  }

  // tar: <name>.sources/ with the files, SHA256SUMS, README.txt; deterministic order and owner
  const unique = [...new Set(files)].sort();
  const top = sourcesName(appimage).replace(/\.tar$/, "");
  const meta = join(STATE, "meta");
  rmSync(meta, { recursive: true, force: true });
  mkdirSync(meta);
  writeFileSync(join(meta, "SHA256SUMS"), unique.map((f) => `${createHash("sha256").update(readFileSync(join(dl, f))).digest("hex")}  ${f}`).join("\n") + "\n");
  writeFileSync(join(meta, "README.txt"), [
    `Debian source packages of the system libraries bundled in ${basename(appimage)}`,
    "(list: THIRD-PARTY-NOTICES-APPIMAGE.txt, inside the AppImage at usr/share/doc/ost-ory/ and next to it).",
    "Unpack one with: dpkg-source -x <package>_<version>.dsc", "",
    ...wanted.map(({ src: s, ver }) => `${s} ${ver}`), "",
  ].join("\n"));
  const out = join(dirname(appimage), sourcesName(appimage));
  const tmp = `${out}.tmp`;
  const common = ["--owner=0", "--group=0", "--numeric-owner", "--mtime=@0", "--sort=name", "--transform", `s,^,${top}/,`];
  // C12-06: "--" so no file name can be read as an option; C12-07: no .tmp left behind on failure
  let size;
  try {
    execFileSync("tar", ["-cf", tmp, ...common, "-C", meta, "README.txt", "SHA256SUMS", "-C", dl, "--", ...unique], { stdio: ["ignore", "ignore", "inherit"] });
    size = statSync(tmp).size;
    if (size > GITHUB_LIMIT) die(`sources tar is ${(size / 1024 ** 3).toFixed(2)} GiB, over the 2 GiB GitHub release asset limit`);
    renameSync(tmp, out);
  } finally {
    rmSync(tmp, { force: true });
  }
  rmSync(meta, { recursive: true, force: true });
  console.log(`appimage-sources: ${wanted.length} source packages, ${unique.length} files, ${(size / 1024 ** 2).toFixed(0)} MiB → ${relative(ROOT, out) || out}`);
}

try {
  main();
} catch (e) {
  if (!(e instanceof Fail)) throw e;
  console.error(`appimage-sources: ${e.message}`);
  process.exitCode = 1;
}
