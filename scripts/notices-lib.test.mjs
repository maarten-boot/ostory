import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cmp, detectLicences, hintIds, isLicenceFile, isNoticesFile, repoUrl, versionCmp } from "./notices-lib.mjs";

const tpl = (id) => readFileSync(new URL(`licenses/${id}.txt`, import.meta.url), "utf8");

describe("T-LIC-04 licence detection and file selection (S-FUN-50, C10-01/05)", () => {
  it("detects licence texts by content", () => {
    expect(detectLicences(tpl("MIT"))).toEqual(["MIT"]);
    expect(detectLicences(tpl("BSD-3-Clause"))).toEqual(["BSD-3-Clause"]);
    expect(detectLicences("CC0 1.0 Universal\n\nStatement of Purpose")).toEqual(["CC0-1.0"]);
    expect(detectLicences("                Apache License\n          Version 2.0, January 2004\n TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION")).toEqual(["Apache-2.0"]);
    expect(detectLicences("Copyright 2016 Dropbox.\nRedistribution and use in source and binary forms, with or without modification. Neither the name of Dropbox")).toEqual(["BSD-3-Clause"]);
    expect(detectLicences("Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.")).toEqual(["ISC"]);
    expect(detectLicences("This is free and unencumbered software released into the public domain.")).toEqual(["Unlicense"]);
    expect(detectLicences("This software is provided 'as-is', without any express or implied warranty. 1. The origin of this software must not be misrepresented")).toEqual(["Zlib"]);
  });
  it("pointer files are not texts", () => {
    expect(detectLicences("Licensed under the Apache License, Version 2.0 <LICENSE-APACHE> or the MIT license <LICENSE-MIT>, at your option.")).toEqual([]);
  });
  it("licence file names: no dotfiles, no SPDX metadata, notices separate", () => {
    for (const f of ["LICENSE", "LICENSE-MIT", "LICENSE.md", "COPYING", "COPYRIGHT", "NOTICE", "UNLICENSE", "license-apache-2.0"]) expect(isLicenceFile(f), f).toBe(true);
    for (const f of [".license_template", "LICENSE.spdx", "license.rs", "THIRD_PARTY_NOTICES.txt", "README.md"]) expect(isLicenceFile(f), f).toBe(false);
    expect(isNoticesFile("THIRD-PARTY-NOTICES.txt")).toBe(true);
    expect(isNoticesFile("THIRD_PARTY_NOTICES")).toBe(true);
  });
  it("name hints on whole tokens", () => {
    expect(hintIds("LICENSE-MIT")).toEqual(["MIT"]);
    expect(hintIds("LICENSE-APACHE")).toEqual(["Apache-2.0"]);
    expect(hintIds("LICENSE.BSD-3-Clause")).toEqual(["BSD-2-Clause", "BSD-3-Clause"]);
    expect(hintIds("UNLICENSE")).toEqual(["Unlicense"]);
    expect(hintIds("LICENSE-ZLIB.md")).toEqual(["Zlib"]);
    expect(hintIds("LICENSE")).toEqual([]);
    expect(hintIds("LICENSE-SUBMITTERS")).toEqual([]); // "mit" inside a word is no hint
  });
});

describe("T-LIC-05 repository URLs and machine-independent order (S-FUN-50, C10-02/06)", () => {
  it("repository forms → https", () => {
    expect(repoUrl("lodash/lodash")).toBe("https://github.com/lodash/lodash");
    expect(repoUrl({ type: "git", url: "git+https://github.com/a/b.git" })).toBe("https://github.com/a/b");
    expect(repoUrl("github:a/b")).toBe("https://github.com/a/b");
    expect(repoUrl("gitlab:a/b")).toBe("https://gitlab.com/a/b");
    expect(repoUrl("git@github.com:a/b.git")).toBe("https://github.com/a/b");
    expect(repoUrl("git+ssh://git@github.com/a/b.git")).toBe("https://github.com/a/b");
    expect(repoUrl("git://github.com/a/b.git")).toBe("https://github.com/a/b");
    expect(repoUrl(undefined)).toBe("");
  });
  it("code-unit name order and numeric versions", () => {
    expect(["d3.x", "d3_x", "d3-array", "@a/b", "ab"].sort(cmp)).toEqual(["@a/b", "ab", "d3-array", "d3.x", "d3_x"]);
    expect(versionCmp("1.10.0", "1.9.3")).toBe(1);
    expect(versionCmp("0.3.0", "0.3.0")).toBe(0);
    expect(versionCmp("2.0.0", "2.0.0-rc.1")).toBe(-1); // shorter part list first; only a tie-break
  });
});
