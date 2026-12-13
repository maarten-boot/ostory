// T-APP-01 (S-FUN-52): AppStream metadata consistent with the Tauri config.
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const conf = JSON.parse(readFileSync(resolve(root, "src-tauri/tauri.conf.json"), "utf8"));
const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
const SRC = "linux/io.github.maarten_boot.ostory.metainfo.xml";
const xml = readFileSync(resolve(root, "src-tauri", SRC), "utf8");
const tag = (name) => [...xml.matchAll(new RegExp(`<${name}[^>]*>([^<]*)</${name}>`, "g"))].map((m) => m[1]);

describe("T-APP-01 AppStream metadata (S-FUN-52)", () => {
  it("id matches the file name", () => {
    expect(tag("id")).toEqual(["io.github.maarten_boot.ostory"]);
  });

  it("launchable is the desktop file Tauri writes", () => {
    expect(tag("launchable")).toEqual([`${conf.productName}.desktop`]);
    expect(tag("name")[0]).toBe(conf.productName);
  });

  it("newest release entry is the app version (package.json, Cargo.toml too; C11-14)", () => {
    const rel = [...xml.matchAll(/<release\b[^>]*>/g)].map((m) => m[0]);
    const entries = rel.map((r) => ({ v: r.match(/version="([^"]+)"/)?.[1], d: r.match(/date="([^"]+)"/)?.[1] }));
    expect(entries.length).toBeGreaterThan(0);
    for (const e of entries) {
      expect(e.d, e.v).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(Date.parse(e.d)), e.d).toBe(false);
    }
    const dates = entries.map((e) => e.d);
    expect(dates).toEqual([...dates].sort().reverse()); // newest first
    expect(entries[0].v).toBe(conf.version);
    expect(pkg.version).toBe(conf.version);
    const cargo = readFileSync(resolve(root, "src-tauri/Cargo.toml"), "utf8");
    expect(packageVersion(cargo)).toBe(conf.version);
  });

  it("licence matches the project", () => {
    expect(tag("project_license")).toEqual([pkg.license]);
  });

  it("shipped in .deb, .rpm and pacman (AppImage: scripts/appimage-notices.mjs, T-APP-03)", () => {
    const l = conf.bundle.linux;
    expect(l.appimage?.files).toBeUndefined();
    for (const b of ["deb", "rpm", "pacman"])
      expect(l[b].files).toEqual({ "/usr/share/metainfo/io.github.maarten_boot.ostory.metainfo.xml": SRC });
    expect(existsSync(resolve(root, "src-tauri", SRC))).toBe(true);
  });
});

/** `version` of the `[package]` table, read line by line (C12-11: arrays like `authors = [..]` may come first). */
function packageVersion(toml) {
  let inPackage = false;
  for (const line of toml.split("\n")) {
    const t = line.trim();
    if (/^\[[^\]]*\]\s*(#.*)?$/.test(t)) inPackage = t.startsWith("[package]");
    else if (inPackage) { const m = /^version\s*=\s*"([^"]+)"/.exec(t); if (m) return m[1]; }
  }
  return null;
}

describe("packageVersion (C12-11)", () => {
  it("reads [package] version after arrays, not from other tables", () => {
    expect(packageVersion('[package]\nname = "x"\nauthors = ["a [b]"]\nversion = "1.2.3"\n[dependencies]\nversion = "9"\n')).toBe("1.2.3");
    expect(packageVersion('[lib]\nversion = "9"\n[package]\nname = "x"\n')).toBeNull();
  });
});

