import { describe, expect, it } from "vitest";
import { packageRoot } from "./bundled-packages.mjs";

describe("T-LIC-01 bundled package of a module id (S-FUN-50)", () => {
  it("plain, scoped, nested, Windows, virtual and query ids", () => {
    expect(packageRoot("/p/node_modules/d3-array/src/max.js")).toBe("/p/node_modules/d3-array");
    expect(packageRoot("/p/node_modules/@d2lang/d2/dist/index.js")).toBe("/p/node_modules/@d2lang/d2");
    expect(packageRoot("/p/node_modules/cose-base/node_modules/layout-base/x.js")).toBe("/p/node_modules/cose-base/node_modules/layout-base");
    expect(packageRoot("C:\\p\\node_modules\\@lezer\\lr\\dist\\index.js")).toBe("C:/p/node_modules/@lezer/lr");
    expect(packageRoot("\0/p/node_modules/katex/dist/katex.mjs?commonjs-proxy")).toBe("/p/node_modules/katex");
    expect(packageRoot("/p/src/main.ts")).toBeNull();
  });
});
