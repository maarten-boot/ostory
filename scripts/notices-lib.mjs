// Pure helpers for third-party-notices.mjs (S-FUN-50); tested by notices-lib.test.mjs. No dependencies.

/** Code-unit string order: same on every machine, unlike localeCompare (C10-06). */
export const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Versions compared numerically per dot part ("1.10.0" > "1.9.3"); non-numeric parts by code unit. */
export function versionCmp(a, b) {
  const pa = String(a).split(/[.+-]/), pb = String(b).split(/[.+-]/);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? "", y = pb[i] ?? "";
    const nx = /^\d+$/.test(x), ny = /^\d+$/.test(y);
    const c = nx && ny ? Number(x) - Number(y) : cmp(x, y);
    if (c) return Math.sign(c);
  }
  return 0;
}

const NOTICES = /third[-_ ]?party[-_ ]?notices/i;
const NOT_TEXT = /\.(rs|[cm]?js|ts|json|html?|toml|ya?ml|py|sh|png|svg|spdx)$/i;

/** Third-party notices file shipped by a package (reproduced whole). */
export const isNoticesFile = (f) => NOTICES.test(f) && !f.startsWith(".");

/** Licence / notice / copyright file in a package root (C10-05: no dotfiles, no metadata like LICENSE.spdx). */
export function isLicenceFile(f) {
  if (f.startsWith(".") || NOT_TEXT.test(f) || NOTICES.test(f)) return false;
  return /licen[cs]e|copying|^notice|^copyright/i.test(f);
}

// File-name hints, matched on whole name tokens (C10-05); used only when the content is not recognised.
const HINTS = [
  [["apache", "apache2"], ["Apache-2.0"]], [["unlicense"], ["Unlicense"]], [["mit"], ["MIT"]],
  [["bsd"], ["BSD-2-Clause", "BSD-3-Clause"]], [["0bsd"], ["0BSD"]], [["zlib"], ["Zlib"]],
  [["mpl", "mozilla"], ["MPL-2.0"]], [["cc0"], ["CC0-1.0"]], [["isc"], ["ISC"]],
  [["boost", "bsl"], ["BSL-1.0"]], [["unicode"], ["Unicode-3.0"]],
];
export function hintIds(f) {
  const toks = f.toLowerCase().split(/[-_.\s]+/);
  if (toks[0] === "unlicense") return ["Unlicense"];
  return HINTS.filter(([words]) => words.some((w) => toks.includes(w))).flatMap(([, ids]) => ids);
}

/** SPDX ids whose licence text this file contains (C10-01). Pointer files ("licensed under …") give []. */
export function detectLicences(text) {
  const t = text.replace(/\s+/g, " ");
  const ids = [];
  if (/Permission is hereby granted, free of charge, to any person obtaining a copy/i.test(t))
    ids.push(/above copyright notice and this permission notice shall be included/i.test(t) ? "MIT" : "MIT-0");
  if (/Apache License,? Version 2\.0, January 2004/i.test(t) || /TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION/i.test(t)) {
    ids.push("Apache-2.0");
    if (/LLVM Exceptions? to the Apache 2\.0 License/i.test(t)) ids.push("Apache-2.0 WITH LLVM-exception");
  }
  if (/Redistribution and use in source and binary forms/i.test(t))
    ids.push(/Neither the name|names of (its|the) contributors may be used|name of the copyright holder/i.test(t) ? "BSD-3-Clause" : "BSD-2-Clause");
  if (/Permission to use, copy, modify, and\/?(or)? distribute this software for any purpose with or without fee is hereby granted/i.test(t))
    ids.push(/provided that the above copyright notice and this permission notice appear in all copies/i.test(t) ? "ISC" : "0BSD");
  if (/provided ['‘]as-is['’], without any express or implied warranty/i.test(t) && /must not be misrepresented/i.test(t)) ids.push("Zlib");
  if (/This is free and unencumbered software released into the public domain/i.test(t)) ids.push("Unlicense");
  if (/CC0 1\.0 Universal/i.test(t) || /Creative Commons Zero/i.test(t)) ids.push("CC0-1.0");
  if (/UNICODE LICENSE V3/i.test(t)) ids.push("Unicode-3.0");
  if (/Boost Software License - Version 1\.0/i.test(t)) ids.push("BSL-1.0");
  if (/Mozilla Public License,? (Version|v\.) ?2\.0/i.test(t) && /Definitions/i.test(t)) ids.push("MPL-2.0");
  return ids;
}

/** Repository field (npm string/object, Cargo URL) → https URL (C10-02). */
export function repoUrl(r) {
  let u = typeof r === "string" ? r : r?.url;
  if (!u) return "";
  u = u.trim();
  const host = { github: "github.com", gitlab: "gitlab.com", bitbucket: "bitbucket.org" };
  let m = u.match(/^(github|gitlab|bitbucket):(.+)$/);
  if (m) u = `https://${host[m[1]]}/${m[2]}`;
  else if (/^[\w.-]+\/[\w.-]+$/.test(u)) u = `https://github.com/${u}`; // npm shorthand owner/repo
  u = u.replace(/^git\+/, "");
  m = u.match(/^(?:ssh:\/\/)?git@([^:/]+)[:/](.+)$/);
  if (m) u = `https://${m[1]}/${m[2]}`;
  return u.replace(/^git:\/\//, "https://").replace(/^http:\/\//, "https://").replace(/\.git$/, "").replace(/\/$/, "");
}
