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
 * Owner package of a file bundled at `rel` (e.g. usr/lib/gdk-pixbuf-2.0/2.10.0/loaders/x.so) — the candidate
 * whose system path ends with the longest part of `rel`'s tail; ties → first package name. null if none.
 */
export function ownerOf(rel, idx) {
  const base = rel.slice(rel.lastIndexOf("/") + 1);
  const cands = idx.get(base);
  if (!cands?.length) return null;
  const parts = rel.split("/");
  const score = (path) => {
    const sp = path.split("/");
    let n = 0;
    while (n < parts.length && n < sp.length && parts[parts.length - 1 - n] === sp[sp.length - 1 - n]) n++;
    return n;
  };
  const sorted = [...cands].sort((a, b) => score(b.path) - score(a.path) || (a.pkg < b.pkg ? -1 : a.pkg > b.pkg ? 1 : 0));
  return sorted[0].pkg;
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
