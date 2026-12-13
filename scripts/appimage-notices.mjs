#!/usr/bin/env node
// S-FUN-51 / F-20: notices for the system libraries the Linux AppImage bundles (WebKitGTK, GTK, GLib, …).
// Runs on the build machine right after `tauri build` (`make release`), because the bundled files come from
// that machine's packages. Debian/Ubuntu build hosts only (dpkg). No dependencies. x86_64 tested; arm64
// (ARCH, tool name) untested (C11-12).
//   1. extract the AppImage
//   2. prune what linuxdeploy-gtk copies from the whole build machine (C11-07): GObject typelibs (the app
//      does not use GObject introspection) and GSettings schemas/overrides of packages the bundled
//      libraries do not depend on and whose schema ids no bundled binary names; recompile the schemas
//   3. list every bundled file, find its Debian package (dpkg file lists); write
//      usr/share/doc/ost-ory/THIRD-PARTY-NOTICES-APPIMAGE.txt: packages, versions, source packages,
//      licences named in their copyright files, how to replace a library and where the source is; texts of
//      the referenced common licences; add missing /usr/share/doc/<pkg>/copyright files
//   4. S-FUN-52: AppStream metadata as usr/share/metainfo/<id>.appdata.xml, desktop file renamed to
//      <id>.desktop (appimagetool needs both names to match the component id; see appimageMetainfo)
//   5. repack with Tauri's own linuxdeploy-plugin-appimage (validates the metadata with appstreamcli when
//      installed); a copy of the notices goes next to the AppImage (for the release page)
// The source package for the bundled libraries is made by appimage-sources.mjs (C11-16).
// Usage: node scripts/appimage-notices.mjs [path/to/App.AppImage]
import { execFileSync } from "node:child_process";
import { closeSync, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, readSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  appimageMetainfo, commonLicenceRefs, debianLicences, dedupeByTarget, dependencyClosure, dottedStrings, indexDpkgLists,
  isOwnOrGenerated, ownersOf, pkgOfList, relationNames, schemaIds,
} from "./appimage-lib.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUNDLE = join(ROOT, "src-tauri", "target", "release", "bundle", "appimage");
const NOTICE_REL = "usr/share/doc/ost-ory/THIRD-PARTY-NOTICES-APPIMAGE.txt";
const MARK = "Ost-ory AppImage: bundled system libraries";
const METAINFO = join(ROOT, "src-tauri", "linux", "io.github.maarten_boot.ostory.metainfo.xml");
const SCHEMAS = "usr/share/glib-2.0/schemas";
const TYPELIBS = "usr/lib/girepository-1.0";
export class Fail extends Error {}
const die = (msg) => { throw new Fail(msg); };
const run = (cmd, args, opts = {}) => {
  try { return execFileSync(cmd, args, { encoding: "utf8", maxBuffer: 256 << 20, ...opts }); }
  catch (e) { die(`${cmd} ${args.slice(0, 3).join(" ")}… failed: ${(e.stderr || e.stdout || e.message || "").toString().trim().slice(0, 2000)}`); }
};
export const sourcesName = (appimage) => basename(appimage).replace(/\.AppImage$/, ".sources.tar");
const noticesCopy = (appimage) => appimage.replace(/\.AppImage$/, ".THIRD-PARTY-NOTICES-APPIMAGE.txt");

/** The AppImage of the current app version (C11-01): an old one from before a version bump is ignored. */
export function currentAppImage(bundleDir) {
  const { version } = JSON.parse(readFileSync(join(ROOT, "src-tauri", "tauri.conf.json"), "utf8"));
  if (!existsSync(bundleDir)) return null;
  const all = readdirSync(bundleDir).filter((f) => f.endsWith(".AppImage"));
  if (!all.length) return null;
  const cur = all.filter((f) => f.includes(`_${version}_`));
  if (cur.length !== 1) die(`expected one AppImage of version ${version} in ${relative(ROOT, bundleDir)}, found: ${all.join(", ")}`);
  return join(bundleDir, cur[0]);
}

function main() {
  const appimage = process.argv[2] ? resolve(process.argv[2]) : currentAppImage(BUNDLE);
  if (!appimage) return console.log("appimage-notices: no AppImage built, nothing to do");
  if (!existsSync(appimage)) die(`${appimage} not found`);
  if (!existsSync("/var/lib/dpkg/info")) die("needs a Debian/Ubuntu build machine (dpkg)");
  const tool = join(dirname(appimage), "tools", "linuxdeploy-plugin-appimage.AppImage");
  if (!existsSync(tool)) die(`${tool} missing (Tauri downloads it during the AppImage build)`);

  // 1. extract (into a private temp dir: --appimage-extract writes ./squashfs-root)
  const work = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "ostory-appimage-"));
  try {
    run(appimage, ["--appimage-extract"], { cwd: work, stdio: ["ignore", "ignore", "pipe"], env: { ...process.env, APPIMAGE_EXTRACT_AND_RUN: "1" } });
    const appdir = join(work, "squashfs-root");
    const meta = appimageMetainfo(readFileSync(METAINFO, "utf8"));
    const hasNotices = existsSync(join(appdir, NOTICE_REL)) && readFileSync(join(appdir, NOTICE_REL), "utf8").includes(MARK);
    const rootLink = lstatSync(join(appdir, meta.desktop), { throwIfNoEntry: false });
    const hasMeta = existsSync(join(appdir, meta.file)) && readFileSync(join(appdir, meta.file), "utf8") === meta.xml
      && existsSync(join(appdir, "usr/share/applications", meta.desktop))
      && !!rootLink?.isSymbolicLink(); // C12-08: root link to the renamed desktop file too
    // C12-08: notices from a run before pruning (C11-07) list the unpruned contents → prune and rewrite them
    const pruned = !existsSync(join(appdir, TYPELIBS));
    const notesOk = hasNotices && pruned;
    let text = notesOk ? readFileSync(join(appdir, NOTICE_REL), "utf8") : null;
    if (notesOk && hasMeta) {
      writeFileSync(noticesCopy(appimage), text); // C11-05: restore the copy for the release page
      return console.log("appimage-notices: AppImage already has its notices and AppStream metadata");
    }
    const done = [];
    if (!notesOk) {
      done.push(prune(appdir));
      text = notices(appdir, appimage);
      done.push(NOTICE_REL);
    }
    if (!hasMeta) { addMetainfo(appdir, meta); done.push(meta.file, meta.desktop); }

    // 5. repack with Tauri's tool (same as tauri build), then replace the AppImage
    run("chmod", ["-R", "a+rX", appdir]); // extraction keeps 0700 dirs; the AppImage tool refuses them
    const out = join(work, basename(appimage));
    run(tool, ["--appdir", appdir], {
      cwd: work, stdio: ["ignore", "ignore", "pipe"],
      env: { ...process.env, ARCH: { x64: "x86_64", arm64: "aarch64" }[process.arch] ?? process.arch, LDAI_OUTPUT: out, APPIMAGE_EXTRACT_AND_RUN: "1", TMPDIR: work },
    });
    if (!existsSync(out)) die("repack gave no AppImage");
    const tmp = `${appimage}.tmp`; // C11-06: never leave a half-written AppImage (temp dir may be another file system)
    copyFileSync(out, tmp);
    renameSync(tmp, appimage);
    writeFileSync(noticesCopy(appimage), text);
    console.log(`appimage-notices: ${done.join("; ")} → ${relative(ROOT, appimage) || appimage}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
    rmSync(`${appimage}.tmp`, { force: true });
  }
}

/** All files under `dir` relative to `root`; symlinks listed, never followed into directories (C11-10). */
function walkFiles(root, dir = root, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f), l = lstatSync(p);
    if (l.isDirectory()) walkFiles(root, p, out);
    else if (!l.isSymbolicLink()) out.push(relative(root, p));
    else if (!statSync(p, { throwIfNoEntry: false })?.isDirectory()) out.push(relative(root, p)); // links to files (dangling too)
  }
  return out;
}

function dpkgIndex() {
  const info = "/var/lib/dpkg/info";
  return indexDpkgLists(readdirSync(info).filter((f) => f.endsWith(".list")).map((f) => [pkgOfList(f), readFileSync(join(info, f), "utf8")]));
}

/** Owners of the bundled files: unambiguous matches first, then ties broken by them (C11-04).
 *  `sureFrom` limits which files may make a package "sure" (C12-10: prune excludes schema files). */
function owners(files, idx, sureFrom = () => true) {
  const first = files.map((rel) => [rel, ownersOf(rel, idx)]);
  const sure = new Set(first.filter(([rel, o]) => o.length === 1 && sureFrom(rel)).map(([, o]) => o[0]));
  return new Map(first.map(([rel, o]) => [rel, o.length > 1 ? ownersOf(rel, idx, sure) : o]));
}

// 2. prune typelibs and unrelated schemas (C11-07); returns a summary for the log
function prune(appdir) {
  const removed = new Set();
  let nTypelibs = 0;
  if (existsSync(join(appdir, TYPELIBS))) { nTypelibs = readdirSync(join(appdir, TYPELIBS)).length; rmSync(join(appdir, TYPELIBS), { recursive: true }); }
  const sdir = join(appdir, SCHEMAS);
  if (!existsSync(sdir)) return `removed ${nTypelibs} typelibs`;

  const idx = dpkgIndex();
  const files = walkFiles(appdir).filter((rel) => !isOwnOrGenerated(rel));
  const own = owners(files, idx, (rel) => !rel.startsWith(`${SCHEMAS}/`));
  const roots = new Set();
  for (const [rel, o] of own) if (!rel.startsWith(`${SCHEMAS}/`)) o.forEach((p) => roots.add(p));
  const deps = new Map(), provides = new Map();
  const q = run("dpkg-query", ["-W", "-f=${Package}\t${db:Status-Status}\t${Pre-Depends}, ${Depends}\t${Provides}\n"]);
  for (const line of q.split("\n")) {
    const [p, status, rel, prov] = line.split("\t");
    if (!p || status !== "installed") continue;
    deps.set(p, [...(deps.get(p) ?? []), ...relationNames(rel)]);
    for (const v of relationNames(prov)) provides.set(v, [...(provides.get(v) ?? []), p]);
  }
  const closure = dependencyClosure([...roots], deps, provides);
  const named = new Set(); // dotted names in every bundled binary
  for (const rel of files) {
    if (rel.startsWith(`${SCHEMAS}/`)) continue;
    const p = join(appdir, rel);
    if (lstatSync(p).isSymbolicLink()) continue;
    const head = Buffer.alloc(4), fd = openSync(p, "r");
    try { readSync(fd, head, 0, 4, 0); } finally { closeSync(fd); }
    if (head.toString("latin1") !== "\x7fELF") continue;
    for (const s of dottedStrings(readFileSync(p))) named.add(s);
  }
  const keepPkg = new Set();
  const schemaFiles = readdirSync(sdir).filter((f) => f !== "gschemas.compiled");
  const ownerOfSchema = (f) => own.get(`${SCHEMAS}/${f}`) ?? [];
  for (const f of schemaFiles) {
    const o = ownerOfSchema(f);
    if (!f.endsWith(".gschema.xml")) continue;
    if (o.some((p) => closure.has(p)) || schemaIds(readFileSync(join(sdir, f), "utf8")).some((id) => named.has(id))) o.forEach((p) => keepPkg.add(p));
  }
  for (const f of schemaFiles) {
    const o = ownerOfSchema(f);
    const keep = f.endsWith(".gschema.xml") || f.endsWith(".enums.xml") ? o.some((p) => keepPkg.has(p) || closure.has(p)) : o.some((p) => closure.has(p));
    if (!keep) { rmSync(join(sdir, f)); o.forEach((p) => removed.add(p)); }
  }
  rmSync(join(sdir, "gschemas.compiled"), { force: true });
  run("glib-compile-schemas", ["--strict", sdir], { stdio: "pipe" });
  const gone = [...removed].filter((p) => !keepPkg.has(p) && !closure.has(p)).sort();
  console.log(`appimage-notices: schemas of ${gone.length} unrelated packages removed: ${gone.join(" ")}`); // build log only
  return `removed ${nTypelibs} typelibs and the schemas of ${gone.length} unrelated packages`;
}

// 4. AppStream metadata (S-FUN-52); also completes a half-done earlier run (C11-11)
function addMetainfo(appdir, meta) {
  const apps = join(appdir, "usr/share/applications");
  const desktops = readdirSync(apps).filter((f) => f.endsWith(".desktop"));
  if (desktops.length !== 1) die(`expected one desktop file in usr/share/applications, found: ${desktops.join(", ") || "none"}`);
  for (const f of readdirSync(appdir)) // root link to the desktop file (appimagetool uses the root one)
    if (f.endsWith(".desktop")) {
      if (!lstatSync(join(appdir, f)).isSymbolicLink()) die(`${f} in the AppDir root is not a link`);
      rmSync(join(appdir, f));
    }
  if (desktops[0] !== meta.desktop) renameSync(join(apps, desktops[0]), join(apps, meta.desktop));
  symlinkSync(`usr/share/applications/${meta.desktop}`, join(appdir, meta.desktop));
  mkdirSync(dirname(join(appdir, meta.file)), { recursive: true });
  writeFileSync(join(appdir, meta.file), meta.xml);
  let validator = true;
  try { execFileSync("appstreamcli", ["--version"], { stdio: "ignore" }); } catch { validator = false; }
  if (validator) {
    try { execFileSync("appstreamcli", ["validate", "--pedantic", "--no-net", join(appdir, meta.file)], { stdio: "pipe" }); }
    catch (e) { die(`AppStream metadata does not validate (appstreamcli ≥ 1.0 needed for <developer>):\n${e.stdout ?? ""}`); }
  } else console.warn("appimage-notices: appstreamcli not installed, AppStream metadata not validated (apt install appstream)");
}

// 3. system-library notices (S-FUN-51); returns the notices text
function notices(appdir, appimage) {
  const files = walkFiles(appdir).sort();
  const own = owners(files.filter((rel) => !isOwnOrGenerated(rel)), dpkgIndex());
  const byPkg = new Map(), unknown = [];
  for (const [rel, o] of own) {
    if (!o.length) { unknown.push(rel); continue; }
    for (const pkg of o) { if (!byPkg.has(pkg)) byPkg.set(pkg, []); byPkg.get(pkg).push(rel); }
  }
  if (unknown.length) die(`bundled files not from a Debian package (review, then extend isOwnOrGenerated or the build):\n  ${unknown.join("\n  ")}`);

  // package facts; multiarch: the line of the native architecture (or "all") wins (C11-09)
  const arch = run("dpkg", ["--print-architecture"]).trim();
  const pkgs = [...byPkg.keys()].sort();
  const q = run("dpkg-query", ["-W", "-f=${Package}\t${Architecture}\t${Version}\t${source:Package}\t${source:Version}\n", ...pkgs]);
  const facts = new Map();
  for (const l of q.trim().split("\n")) {
    const [p, a, v, sp, sv] = l.split("\t");
    if (facts.has(p) && a !== arch && a !== "all") continue;
    facts.set(p, { v, sp, sv });
  }
  const osRel = readFileSync("/etc/os-release", "utf8");
  const osName = osRel.match(/^PRETTY_NAME="?([^"\n]*)"?/m)?.[1] ?? "Debian-based system";
  const isUbuntu = /^ID=ubuntu$/m.test(osRel) || /^ID_LIKE="?[^"\n]*\bubuntu\b/m.test(osRel); // C11-08
  const refs = new Set();
  const L = [];
  const rule = (c = "=") => L.push(c.repeat(78));
  L.push(MARK, "");
  L.push("The Linux AppImage of Ost-ory contains, besides Ost-ory and the components listed in");
  L.push("THIRD-PARTY-NOTICES.txt, the system libraries and data files below, from the packages of");
  L.push(`${osName} on the build machine. They were bundled by linuxdeploy: binaries are unchanged`);
  L.push("except for their library search path (RUNPATH) and stripped symbols; no source code was changed.");
  L.push("They are under various licences, many under the GNU LGPL or GPL. Each package's own copyright file");
  L.push("is included at usr/share/doc/<package>/copyright inside the AppImage.", "");
  L.push("Replacing a library (for the LGPL libraries): they are separate shared objects, dynamically");
  L.push("linked. Run the AppImage with --appimage-extract, replace the file in squashfs-root/usr/lib/, then");
  L.push("start squashfs-root/AppRun.", "");
  L.push("Source code of these exact versions: the file");
  L.push(`  ${sourcesName(appimage)}`);
  L.push("on the same download page (release) as this AppImage holds the Debian source packages of all");
  L.push("packages below. They are also available from the distribution:");
  L.push("  apt-get source <source package>=<source version>");
  L.push(isUbuntu ? "  https://launchpad.net/ubuntu/+source/<source package>/<source version>"
                  : "  https://snapshot.debian.org/package/<source package>/<source version>/");
  L.push("");
  rule();
  L.push(`Packages (${pkgs.length}): package version  [licences named in the package's Debian copyright file;`);
  L.push("they cover the whole source package, not only the bundled files]  source: source package version");
  rule();
  for (const p of pkgs) {
    const f = facts.get(p) ?? die(`${p}: not in dpkg-query`);
    const cfile = `/usr/share/doc/${p}/copyright`;
    const ctext = existsSync(cfile) ? readFileSync(cfile, "utf8") : die(`${cfile} missing`);
    for (const r of commonLicenceRefs(ctext)) refs.add(r);
    const doc = join(appdir, "usr/share/doc", p, "copyright");
    if (!existsSync(doc)) { mkdirSync(dirname(doc), { recursive: true }); copyFileSync(cfile, doc); }
    L.push("", `${p} ${f.v}  [${debianLicences(ctext).join(", ") || "see copyright file"}]`);
    L.push(`    source: ${f.sp || p} ${f.sv || f.v}`);
    for (const rel of byPkg.get(p)) L.push(`    ${rel}`);
  }
  L.push("");
  rule();
  L.push("Licence texts referred to by the copyright files (/usr/share/common-licenses)");
  rule();
  const cl = "/usr/share/common-licenses";
  const present = [...refs].filter((r) => existsSync(join(cl, r)) && !statSync(join(cl, r)).isDirectory());
  for (const names of dedupeByTarget(present, (r) => realpathSync(join(cl, r))).sort((a, b) => (a[0] < b[0] ? -1 : 1))) { // C11-15
    L.push("", "-".repeat(78), names.join(" = "), "-".repeat(78), "", readFileSync(join(cl, names[0]), "utf8").replace(/\s+$/, ""));
  }
  const text = L.join("\n").replace(/[ \t]+$/gm, "") + "\n";
  mkdirSync(dirname(join(appdir, NOTICE_REL)), { recursive: true });
  writeFileSync(join(appdir, NOTICE_REL), text);
  return text;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (e) {
    if (!(e instanceof Fail)) throw e;
    console.error(`appimage-notices: ${e.message}`);
    process.exitCode = 1;
  }
}
