// Pure helpers for appimage-notices.mjs (S-FUN-51, F-20); tested by appimage-lib.test.mjs. No dependencies.

/** dpkg file lists ("path" lines per package) → Map basename → [{pkg, path}]. */
export function indexDpkgLists(lists) {
  const idx = new Map();
  for (const [pkg, text] of lists) {
    for (const path of text.split("\n")) {
      if (!/^\/(usr\/)?(lib|share)\//.test(path)) continue;
      const base = path.slice(path.lastIndexOf("/") + 1);
      if (!base) continue;
      if (!idx.has(base)) idx.set(base, []);
      idx.get(base).push({ pkg, path });
    }
  }
  return idx;
}

/**
 * Owner packages of a file bundled at `rel` (e.g. usr/lib/gdk-pixbuf-2.0/2.10.0/loaders/x.so): the candidates
 * whose system path ends with the longest part of `rel`'s tail. linuxdeploy-gtk also copies GTK modules flat
 * into usr/lib/, where only the base name matches and several packages tie (C11-04): then the tied candidates
 * in `preferred` (packages that own another bundled file without a tie) win; still tied → all of them, sorted.
 * [] if none.
 */
export function ownersOf(rel, idx, preferred = new Set()) {
  const base = rel.slice(rel.lastIndexOf("/") + 1);
  const cands = idx.get(base);
  if (!cands?.length) return [];
  const parts = rel.split("/");
  const score = (path) => {
    const sp = path.split("/");
    let n = 0;
    while (n < parts.length && n < sp.length && parts[parts.length - 1 - n] === sp[sp.length - 1 - n]) n++;
    return n;
  };
  const best = Math.max(...cands.map((c) => score(c.path)));
  const tied = [...new Set(cands.filter((c) => score(c.path) === best).map((c) => c.pkg))].sort(cmp);
  const pref = tied.filter((p) => preferred.has(p));
  return pref.length ? pref : tied;
}

/** Owner of `rel` when unambiguous, else the first of the tied owners (see ownersOf). null if none. */
export const ownerOf = (rel, idx, preferred) => ownersOf(rel, idx, preferred)[0] ?? null;

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Package names in a dpkg relation field ("a (>= 1), b:any | c, d") → ["a", "b", "c", "d"]; alternatives
 * are all included (closure is conservative: keeps more, never less).
 */
export function relationNames(field) {
  const names = [];
  for (const part of (field ?? "").split(/[,|]/)) {
    const m = part.trim().match(/^([a-z0-9][a-z0-9+.-]*)/);
    if (m) names.push(m[1]);
  }
  return names;
}

/**
 * Packages reachable from `roots` over Depends/Pre-Depends. `deps`: Map name → [names]; `provides`:
 * Map virtual name → [real packages] (e.g. gsettings-backend → dconf-gsettings-backend).
 */
export function dependencyClosure(roots, deps, provides = new Map()) {
  const seen = new Set();
  const todo = [...roots];
  while (todo.length) {
    const p = todo.pop();
    if (seen.has(p)) continue;
    const real = deps.has(p) ? [p] : provides.get(p) ?? [];
    for (const r of real) {
      if (r !== p && seen.has(r)) continue;
      seen.add(r);
      for (const d of deps.get(r) ?? []) if (!seen.has(d)) todo.push(d);
    }
  }
  return seen;
}

/** Schema ids defined in a GSettings schema file (`<schema id="org.x.y">`). */
export const schemaIds = (xml) => [...xml.matchAll(/<schema\b[^>]*\bid="([^"]+)"/g)].map((m) => m[1]);

/** Dotted names (org.gtk.Settings.FileChooser …) in a binary, as a Set: which schemas the code refers to. */
export function dottedStrings(buf) {
  const out = new Set();
  for (const m of buf.toString("latin1").matchAll(/[A-Za-z][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+){2,}/g)) out.add(m[0]);
  return out;
}

/** "    source: <package> <version>" lines of the AppImage notices → unique [{src, ver}], sorted. */
export function noticeSources(text) {
  const seen = new Map();
  for (const m of text.matchAll(/^ {4}source: (\S+) (\S+)$/gm)) seen.set(`${m[1]}=${m[2]}`, { src: m[1], ver: m[2] });
  return [...seen.values()].sort((a, b) => cmp(a.src, b.src) || cmp(a.ver, b.ver));
}

/** common-licenses names → unique by target file (GPL → GPL-3 is a link: print once, name both). */
export function dedupeByTarget(names, realOf) {
  const byTarget = new Map();
  for (const n of names) {
    const t = realOf(n);
    if (!byTarget.has(t)) byTarget.set(t, []);
    byTarget.get(t).push(n);
  }
  return [...byTarget.values()].map((ns) => ns.sort(cmp));
}

/** Package name from a dpkg list file name ("libfoo1:amd64.list" → "libfoo1"). */
export const pkgOfList = (file) => file.replace(/\.list$/, "").replace(/:.*$/, "");

/** Licence names in a Debian copyright file: DEP-5 `License:` fields, else common-licenses references. */
export function debianLicences(text) {
  const ids = new Set();
  for (const m of text.matchAll(/^License:[ \t]*(.+)$/gm)) ids.add(m[1].trim());
  if (!ids.size) for (const m of text.matchAll(/common-licenses\/([A-Za-z0-9.+-]*[A-Za-z0-9+])/g)) ids.add(m[1]);
  return [...ids].sort();
}

/** /usr/share/common-licenses files a copyright file refers to (their texts go into the notices). */
export function commonLicenceRefs(text) {
  const refs = new Set();
  for (const m of text.matchAll(/common-licenses\/([A-Za-z0-9.+-]*[A-Za-z0-9+])/g)) refs.add(m[1]);
  return [...refs].sort();
}

/** Files that the AppImage tools generate (caches) or that belong to Ost-ory itself: not third-party. */
export function isOwnOrGenerated(rel) {
  return (
    /^usr\/bin\/ost-ory$/.test(rel) ||
    /^usr\/share\/(applications|icons|pixmaps|metainfo)\//.test(rel) ||
    /^usr\/share\/doc\//.test(rel) ||
    /^usr\/lib\/ost-ory\//i.test(rel) || /^usr\/lib\/Ost-ory\//.test(rel) ||
    /(^|\/)(gschemas\.compiled|loaders\.cache|immodules\.cache|giomodule\.cache)$/.test(rel) ||
    !rel.startsWith("usr/")
  );
}

// S-FUN-52: AppImage variant of the AppStream metadata. appimagetool only looks for
// usr/share/metainfo/<desktop file name>.appdata.xml and fails on any appstreamcli warning, incl. a file
// name that differs from the component id; Tauri names the desktop file after productName. So inside the
// AppImage the desktop file is renamed to <id>.desktop and the launchable follows it.
export function appimageMetainfo(xml) {
  const ids = [...xml.matchAll(/<id>([^<]+)<\/id>/g)].map((m) => m[1].trim());
  if (ids.length !== 1) throw new Error(`metainfo: expected one <id>, found ${ids.length}`);
  const re = /(<launchable type="desktop-id">)[^<]+(<\/launchable>)/;
  if (!re.test(xml)) throw new Error("metainfo: no desktop-id launchable");
  const id = ids[0], desktop = `${id}.desktop`;
  return { id, desktop, file: `usr/share/metainfo/${id}.appdata.xml`, xml: xml.replace(re, `$1${desktop}$2`) };
}

/**
 * C11-16: the build machine's apt sources as source-package (deb-src) sources, for a private apt state
 * (no root, system unchanged). files: [[name, text]] of /etc/apt/sources.list and sources.list.d/*.list|*.sources.
 * deb822 stanzas with Types containing "deb" → "Types: deb-src"; one-line "deb …" → "deb-src …"; others dropped.
 */
export function debSrcSources(files) {
  const out = [];
  for (const [name, text] of files) {
    if (name.endsWith(".sources")) {
      const stanzas = text.split(/\n\s*\n/).map((st) => st.split("\n").filter((l) => l.trim() && !l.startsWith("#")).join("\n")).filter(Boolean);
      const kept = stanzas.filter((st) => /^Types:.*\bdeb\b/im.test(st)).map((st) => st.replace(/^Types:.*$/im, "Types: deb-src"));
      if (kept.length) out.push([name, kept.join("\n\n") + "\n"]);
    } else if (name.endsWith(".list")) {
      const lines = text.split("\n").filter((l) => /^deb\s/.test(l)).map((l) => l.replace(/^deb\s/, "deb-src "));
      if (lines.length) out.push([name, lines.join("\n") + "\n"]);
    }
  }
  return out;
}

/** Version without epoch, as in Debian file names ("1:2.3-1" → "2.3-1"). */
export const noEpoch = (v) => v.replace(/^\d+:/, "");

/** Files a .dsc refers to (Checksums-Sha256 or Files section), plus the .dsc itself. */
export function dscFiles(dscName, text) {
  const sec = text.match(/^Checksums-Sha256:\n((?:[ \t].*\n?)+)/m) ?? text.match(/^Files:\n((?:[ \t].*\n?)+)/m);
  if (!sec) throw new Error(`${dscName}: no file list`);
  const names = [dscName, ...sec[1].trim().split("\n").map((l) => l.trim().split(/\s+/).pop())];
  // C12-06: names come from a downloaded file; a leading "-" would be a tar option, "/" or ".." leaves the cache
  const bad = names.filter((n) => !DSC_NAME.test(n));
  if (bad.length) throw new Error(`${dscName}: unexpected file name(s) in the .dsc: ${bad.join(", ")}`);
  return names;
}
/** Debian source file names: package, version and extension characters only. */
export const DSC_NAME = /^[A-Za-z0-9][A-Za-z0-9+._~-]*$/;

