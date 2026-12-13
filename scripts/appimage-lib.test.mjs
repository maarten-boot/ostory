import { describe, expect, it } from "vitest";
import { appimageMetainfo, commonLicenceRefs, debSrcSources, dedupeByTarget, dscFiles, noEpoch, dependencyClosure, dottedStrings, noticeSources, ownersOf, relationNames, schemaIds, debianLicences, indexDpkgLists, isOwnOrGenerated, ownerOf, pkgOfList } from "./appimage-lib.mjs";

describe("T-LIC-06 AppImage bundled-library mapping (S-FUN-51, F-20)", () => {
  const idx = indexDpkgLists([
    ["libglib2.0-0t64", "/.\n/usr/lib/x86_64-linux-gnu/libgio-2.0.so.0\n/usr/share/doc/libglib2.0-0t64/copyright"],
    ["libgdk-pixbuf-2.0-0", "/usr/lib/x86_64-linux-gnu/gdk-pixbuf-2.0/2.10.0/loaders/libpixbufloader-png.so"],
    ["other-loader", "/usr/lib/x86_64-linux-gnu/other/libpixbufloader-png.so"],
    ["librsvg2-common", "/usr/lib/x86_64-linux-gnu/gdk-pixbuf-2.0/2.10.0/loaders/libpixbufloader-svg.so"],
    ["notes-app", "/usr/share/glib-2.0/schemas/org.example.Notes.gschema.xml"],
  ]);
  it("maps bundled files to packages by name and path tail", () => {
    expect(ownerOf("usr/lib/libgio-2.0.so.0", idx)).toBe("libglib2.0-0t64");
    expect(ownerOf("usr/lib/gdk-pixbuf-2.0/2.10.0/loaders/libpixbufloader-png.so", idx)).toBe("libgdk-pixbuf-2.0-0");
    expect(ownerOf("usr/lib/gdk-pixbuf-2.0/2.10.0/loaders/libpixbufloader-svg.so", idx)).toBe("librsvg2-common");
    expect(ownerOf("usr/share/glib-2.0/schemas/org.example.Notes.gschema.xml", idx)).toBe("notes-app");
    expect(ownerOf("usr/lib/libunknown.so.1", idx)).toBeNull();
  });
  it("list file names, own and generated files", () => {
    expect(pkgOfList("libfoo1:amd64.list")).toBe("libfoo1");
    expect(pkgOfList("bar.list")).toBe("bar");
    for (const f of ["usr/bin/ost-ory", "usr/share/icons/hicolor/32x32/apps/ost-ory.png", "usr/lib/Ost-ory/THIRD-PARTY-NOTICES.txt",
      "usr/share/glib-2.0/schemas/gschemas.compiled", "usr/share/metainfo/io.github.maarten_boot.ostory.appdata.xml", "usr/lib/gdk-pixbuf-2.0/2.10.0/loaders.cache", "AppRun", "apprun-hooks/x.sh"])
      expect(isOwnOrGenerated(f), f).toBe(true);
    expect(isOwnOrGenerated("usr/lib/libgtk-3.so.0")).toBe(false);
  });
  it("licences from Debian copyright files", () => {
    const dep5 = "Format: https://www.debian.org/doc/packaging-manuals/copyright-format/1.0/\n\nFiles: *\nLicense: LGPL-2.1+\n\nFiles: x/*\nLicense: MIT\n\nLicense: LGPL-2.1+\n On Debian systems, see /usr/share/common-licenses/LGPL-2.1.\n";
    expect(debianLicences(dep5)).toEqual(["LGPL-2.1+", "MIT"]);
    expect(commonLicenceRefs(dep5)).toEqual(["LGPL-2.1"]);
    const old = "This library is free software; see /usr/share/common-licenses/LGPL-2 and /usr/share/common-licenses/GPL-3.";
    expect(debianLicences(old)).toEqual(["GPL-3", "LGPL-2"]);
  });
});

describe("T-APP-03 AppImage AppStream metadata (S-FUN-52)", () => {
  const xml = '<component type="desktop-application">\n  <id>io.example.app</id>\n  <launchable type="desktop-id">App.desktop</launchable>\n</component>\n';
  it("desktop file and metainfo named after the component id", () => {
    const m = appimageMetainfo(xml);
    expect(m.id).toBe("io.example.app");
    expect(m.desktop).toBe("io.example.app.desktop");
    expect(m.file).toBe("usr/share/metainfo/io.example.app.appdata.xml");
    expect(m.xml).toContain('<launchable type="desktop-id">io.example.app.desktop</launchable>');
    expect(m.xml).not.toContain("App.desktop");
  });
  it("rejects metadata without one id or launchable", () => {
    expect(() => appimageMetainfo("<component/>")).toThrow(/id/);
    expect(() => appimageMetainfo("<component><id>a.b.c</id></component>")).toThrow(/launchable/);
  });
});

describe("T-LIC-08 AppImage notices fixes (S-FUN-51, C11)", () => {
  const idx = indexDpkgLists([
    ["ibus-gtk", "/usr/lib/x86_64-linux-gnu/gtk-2.0/2.10.0/immodules/im-ibus.so"],
    ["ibus-gtk3", "/usr/lib/x86_64-linux-gnu/gtk-3.0/3.0.0/immodules/im-ibus.so"],
    ["a-pkg", "/usr/lib/x86_64-linux-gnu/flat.so"],
    ["b-pkg", "/usr/lib/x86_64-linux-gnu/other/flat.so"],
  ]);
  it("flat copies: tie broken by packages owning a longer match (C11-04)", () => {
    expect(ownersOf("usr/lib/gtk-3.0/3.0.0/immodules/im-ibus.so", idx)).toEqual(["ibus-gtk3"]);
    expect(ownersOf("usr/lib/im-ibus.so", idx)).toEqual(["ibus-gtk", "ibus-gtk3"]);
    expect(ownersOf("usr/lib/im-ibus.so", idx, new Set(["ibus-gtk3"]))).toEqual(["ibus-gtk3"]);
    expect(ownersOf("usr/lib/nothing.so", idx)).toEqual([]);
  });
  it("dependency closure over Depends, alternatives and virtual packages (C11-07)", () => {
    expect(relationNames("libc6 (>= 2.34), libglib2.0-0t64:any | libfoo, gsettings-backend")).toEqual(["libc6", "libglib2.0-0t64", "libfoo", "gsettings-backend"]);
    expect(relationNames("")).toEqual([]);
    const deps = new Map([["libgtk-3-0t64", ["libgtk-3-common", "libc6"]], ["libgtk-3-common", ["gsettings-backend"]], ["dconf-gsettings-backend", []], ["libc6", []], ["baobab", ["libgtk-3-0t64"]]]);
    const c = dependencyClosure(["libgtk-3-0t64"], deps, new Map([["gsettings-backend", ["dconf-gsettings-backend"]]]));
    expect([...c].sort()).toEqual(["dconf-gsettings-backend", "libc6", "libgtk-3-0t64", "libgtk-3-common"]);
    expect(c.has("baobab")).toBe(false);
  });
  it("schema ids and dotted names in binaries", () => {
    expect(schemaIds('<schemalist><schema id="org.gtk.Settings.FileChooser" path="/x/"><key/></schema><schema path="/y/" id="org.a.B"/></schemalist>')).toEqual(["org.gtk.Settings.FileChooser", "org.a.B"]);
    const s = dottedStrings(Buffer.from("\0\x01org.gtk.Settings.FileChooser\0libfoo.so.1\0org.gnome.desktop.interface\0x.y\0"));
    expect(s.has("org.gtk.Settings.FileChooser")).toBe(true);
    expect(s.has("org.gnome.desktop.interface")).toBe(true);
    expect(s.has("x.y")).toBe(false);
  });
  it("source packages from the notices (C11-16)", () => {
    const t = "libx 1-1  [LGPL-2.1+]\n    source: x 1-1\n    usr/lib/libx.so.1\nliby 2  [MIT]\n    source: x 1-1\nlibz 3  [MIT]\n    source: z 3\n";
    expect(noticeSources(t)).toEqual([{ src: "x", ver: "1-1" }, { src: "z", ver: "3" }]);
  });
  it("common licence texts deduplicated by link target (C11-15)", () => {
    const real = { GPL: "GPL-3", "GPL-3": "GPL-3", "LGPL-2.1": "LGPL-2.1" };
    expect(dedupeByTarget(["GPL", "GPL-3", "LGPL-2.1"], (n) => real[n])).toEqual([["GPL", "GPL-3"], ["LGPL-2.1"]]);
  });
});

describe("T-LIC-09 AppImage source package helpers (S-FUN-53, C11-16)", () => {
  it("apt sources as deb-src", () => {
    const deb822 = "Types: deb\nURIs: http://archive.ubuntu.com/ubuntu/\nSuites: resolute resolute-updates\nComponents: main\nSigned-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg\n\n# off\nTypes: deb-src\nURIs: http://x/\nSuites: s\nComponents: main\n";
    const r = debSrcSources([["ubuntu.sources", deb822], ["x.list", "# c\ndeb [arch=amd64 signed-by=/k.gpg] https://cli.example/p stable main\n"], ["ubuntu.sources.orig", "Types: deb\n"]]);
    expect(r.map(([n]) => n)).toEqual(["ubuntu.sources", "x.list"]);
    expect(r[0][1]).toContain("Types: deb-src\nURIs: http://archive.ubuntu.com/ubuntu/");
    expect(r[0][1].match(/Types:/g).length).toBe(2);
    expect(r[1][1]).toBe("deb-src [arch=amd64 signed-by=/k.gpg] https://cli.example/p stable main\n");
  });
  it("versions and .dsc file lists", () => {
    expect(noEpoch("1:2.80.0-6ubuntu3")).toBe("2.80.0-6ubuntu3");
    expect(noEpoch("2.0-1")).toBe("2.0-1");
    const dsc = "Format: 3.0 (quilt)\nSource: x\nChecksums-Sha256:\n aaa 10 x_1.orig.tar.xz\n bbb 2 x_1-1.debian.tar.xz\nFiles:\n c 10 x_1.orig.tar.xz\n";
    expect(dscFiles("x_1-1.dsc", dsc)).toEqual(["x_1-1.dsc", "x_1.orig.tar.xz", "x_1-1.debian.tar.xz"]);
    expect(() => dscFiles("y.dsc", "Source: y\n")).toThrow(/no file list/);
    for (const evil of ["--to-command=sh", "../../etc/passwd", "a/b.tar.xz", ".hidden"]) {
      expect(() => dscFiles("x_1-1.dsc", `Files:\n c 10 ${evil}\n`), evil).toThrow(/unexpected file name/);
    }
    expect(dscFiles("glib2.0_2.80.0-6ubuntu3.dsc", "Files:\n c 1 glib2.0_2.80.0.orig.tar.xz\n")).toHaveLength(2);
  });
});

