import { describe, expect, it } from "vitest";
import { appimageMetainfo, commonLicenceRefs, debianLicences, indexDpkgLists, isOwnOrGenerated, ownerOf, pkgOfList } from "./appimage-lib.mjs";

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
