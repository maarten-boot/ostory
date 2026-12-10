import { describe, expect, it } from "vitest";
import { spdxAllowed } from "./spdx.mjs";

const ALLOW = new Set(["MIT", "ISC", "Apache-2.0", "Apache-2.0 WITH LLVM-exception"]);
const ok = (e) => spdxAllowed(e, ALLOW);

describe("T-SEC-05b SPDX licence expressions (S-FUN-25)", () => {
  it("single ids", () => {
    expect(ok("MIT")).toBe(true);
    expect(ok("GPL-3.0")).toBe(false);
    expect(ok("")).toBe(false);
  });
  it("OR: any side, AND: every side", () => {
    expect(ok("MIT OR GPL-3.0")).toBe(true);
    expect(ok("(MIT OR GPL-3.0)")).toBe(true);
    expect(ok("MIT AND ISC")).toBe(true);
    expect(ok("MIT AND GPL-3.0")).toBe(false);
  });
  it("precedence and parentheses (C3-05)", () => {
    expect(ok("(MIT OR ISC) AND GPL-3.0")).toBe(false);
    expect(ok("GPL-3.0 AND (MIT OR ISC)")).toBe(false);
    expect(ok("GPL-3.0 OR MIT AND ISC")).toBe(true); // = GPL OR (MIT AND ISC)
    expect(ok("MIT AND ISC OR GPL-3.0")).toBe(true);
    expect(ok("MIT AND (ISC OR GPL-3.0)")).toBe(true);
    expect(ok("mit or gpl-3.0")).toBe(false); // ids are case-sensitive in the allowlist
  });
  it("WITH exceptions", () => {
    expect(ok("Apache-2.0 WITH LLVM-exception")).toBe(true);
    expect(ok("Apache-2.0 WITH Other-exception")).toBe(false);
    expect(ok("(Apache-2.0 WITH LLVM-exception OR GPL-3.0) AND MIT")).toBe(true);
  });
  it("malformed fails closed", () => {
    for (const e of ["(MIT", "MIT)", "MIT OR", "AND MIT", "MIT MIT", "MIT WITH", "()"]) expect(ok(e), e).toBe(false);
  });
});
