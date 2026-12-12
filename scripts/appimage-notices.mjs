#!/usr/bin/env node
// S-FUN-51 / F-20: notices for the system libraries the Linux AppImage bundles (WebKitGTK, GTK, GLib, …;
// mostly LGPL). Runs on the build machine right after `tauri build` (`make release`), because the bundled
// files come from that machine's packages. Debian/Ubuntu build hosts only (dpkg). No dependencies.
//   1. extract the AppImage, list every bundled file, find its Debian package (dpkg file lists)
//   2. write usr/share/doc/ost-ory/THIRD-PARTY-NOTICES-APPIMAGE.txt: packages, versions, source packages,
//      licences, how to get the source and to replace a library; texts of the referenced common licences
//   3. add missing /usr/share/doc/<pkg>/copyright files, repack the AppImage with Tauri's own
//      linuxdeploy-plugin-appimage; a copy of the notices goes next to the AppImage (for the release page)
// Usage: node scripts/appimage-notices.mjs [path/to/App.AppImage]
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { commonLicenceRefs, debianLicences, indexDpkgLists, isOwnOrGenerated, ownerOf, pkgOfList } from "./appimage-lib.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUNDLE = join(ROOT, "src-tauri", "target", "release", "bundle", "appimage");
const NOTICE_REL = "usr/share/doc/ost-ory/THIRD-PARTY-NOTICES-APPIMAGE.txt";
const MARK = "Ost-ory AppImage: bundled system libraries";
class Fail extends Error {}
const die = (msg) => { throw new Fail(msg); };
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: "utf8", maxBuffer: 64 << 20, ...opts });

function main() {
  const appimage = process.argv[2] ?? (existsSync(BUNDLE) ? readdirSync(BUNDLE).filter((f) => f.endsWith(".AppImage")).map((f) => join(BUNDLE, f))[0] : null);
  if (!appimage || !existsSync(appimage)) return console.log("appimage-notices: no AppImage built, nothing to do");
  if (!existsSync("/var/lib/dpkg/info")) die("needs a Debian/Ubuntu build machine (dpkg)");
  const tool = join(dirname(appimage), "tools", "linuxdeploy-plugin-appimage.AppImage");
  if (!existsSync(tool)) die(`${relative(ROOT, tool)} missing (Tauri downloads it during the AppImage build)`);

  // 1. extract (into a private temp dir: --appimage-extract writes ./squashfs-root)
  const work = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "ostory-appimage-"));
  try {
    run(appimage, ["--appimage-extract"], { cwd: work, stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, APPIMAGE_EXTRACT_AND_RUN: "1" } });
    const appdir = join(work, "squashfs-root");
    if (existsSync(join(appdir, NOTICE_REL)) && readFileSync(join(appdir, NOTICE_REL), "utf8").includes(MARK)) {
      return console.log("appimage-notices: AppImage already has its notices");
    }
    const files = [];
    (function walk(d) {
      for (const f of readdirSync(d)) {
        const p = join(d, f), st = statSync(p, { throwIfNoEntry: false });
        if (!st) continue; // dangling link
        if (st.isDirectory()) walk(p); else files.push(relative(appdir, p));
      }
    })(appdir);

    const info = "/var/lib/dpkg/info";
    const idx = indexDpkgLists(readdirSync(info).filter((f) => f.endsWith(".list")).map((f) => [pkgOfList(f), readFileSync(join(info, f), "utf8")]));
    const byPkg = new Map(), unknown = [];
    for (const rel of files.sort()) {
      if (isOwnOrGenerated(rel)) continue;
      const pkg = ownerOf(rel, idx);
      if (!pkg) { unknown.push(rel); continue; }
      if (!byPkg.has(pkg)) byPkg.set(pkg, []);
      byPkg.get(pkg).push(rel);
    }
    if (unknown.length) die(`bundled files not from a Debian package (review, then extend isOwnOrGenerated or the build):\n  ${unknown.join("\n  ")}`);

    // 2. package facts
    const pkgs = [...byPkg.keys()].sort();
    const q = run("dpkg-query", ["-W", "-f=${Package}\t${Version}\t${source:Package}\t${source:Version}\n", ...pkgs]);
    const facts = new Map(q.trim().split("\n").map((l) => { const [p, v, sp, sv] = l.split("\t"); return [p, { v, sp, sv }]; }));
    const osRel = readFileSync("/etc/os-release", "utf8");
    const osName = osRel.match(/^PRETTY_NAME="?([^"\n]*)"?/m)?.[1] ?? "Debian-based system";
    const isUbuntu = /^ID=ubuntu$/m.test(osRel);
    const refs = new Set();
    const L = [];
    const rule = (c = "=") => L.push(c.repeat(78));
    L.push(MARK, "");
    L.push("The Linux AppImage of Ost-ory contains, besides Ost-ory and the components listed in");
    L.push("THIRD-PARTY-NOTICES.txt, the system libraries below. They were copied unmodified from the packages");
    L.push(`of ${osName} on the build machine. Most are under the GNU LGPL; each package's own`);
    L.push("copyright file is included at usr/share/doc/<package>/copyright inside the AppImage.", "");
    L.push("Replacing a library (LGPL): the libraries are separate shared objects, dynamically linked.");
    L.push("Run the AppImage with --appimage-extract, replace the file in squashfs-root/usr/lib/, then start");
    L.push("squashfs-root/AppRun.", "");
    L.push("Source code of these exact versions: the distribution's source packages, e.g.");
    L.push("  apt-get source <source package>=<source version>");
    L.push(isUbuntu ? "  https://launchpad.net/ubuntu/+source/<source package>/<source version>"
                    : "  https://snapshot.debian.org/package/<source package>/<source version>/");
    L.push("");
    rule();
    L.push(`Packages (${pkgs.length}): package version  [licences]  source: source package version`);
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
    for (const r of [...refs].sort()) {
      const f = join("/usr/share/common-licenses", r);
      if (!existsSync(f) || statSync(f).isDirectory()) continue;
      L.push("", "-".repeat(78), r, "-".repeat(78), "", readFileSync(f, "utf8").replace(/\s+$/, ""));
    }
    const text = L.join("\n").replace(/[ \t]+$/gm, "") + "\n";
    mkdirSync(dirname(join(appdir, NOTICE_REL)), { recursive: true });
    writeFileSync(join(appdir, NOTICE_REL), text);

    // 3. repack with Tauri's tool (same as tauri build), then replace the AppImage
    run("chmod", ["-R", "a+rX", appdir]); // extraction keeps 0700 dirs; the AppImage tool refuses them
    const out = join(work, basename(appimage));
    run(tool, ["--appdir", appdir], {
      cwd: work, stdio: ["ignore", "ignore", "inherit"],
      env: { ...process.env, ARCH: { x64: "x86_64", arm64: "aarch64" }[process.arch] ?? process.arch, LDAI_OUTPUT: out, APPIMAGE_EXTRACT_AND_RUN: "1", TMPDIR: work },
    });
    if (!existsSync(out)) die("repack gave no AppImage");
    copyFileSync(out, appimage); // temp dir may be on another file system (no rename)
    writeFileSync(appimage.replace(/\.AppImage$/, ".THIRD-PARTY-NOTICES-APPIMAGE.txt"), text);
    console.log(`appimage-notices: ${pkgs.length} packages, ${files.length} files checked; ${NOTICE_REL} added to ${relative(ROOT, appimage)}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

try {
  main();
} catch (e) {
  if (!(e instanceof Fail)) throw e;
  console.error(`appimage-notices: ${e.message}`);
  process.exitCode = 1;
}
