import { describe, expect, it } from "vitest";
import conf from "../../src-tauri/tauri.conf.json";

describe("tauri.conf.json", () => {
  it("T-HARD-04 identifier fixed (S-FUN-28)", () => {
    expect(conf.identifier).toBe("io.github.maarten-boot.ostory");
  });
  it("T-HARD-02 production CSP: no unsafe-inline, no remote origins", () => {
    const csp = conf.app.security.csp;
    expect(csp).not.toContain("unsafe-inline");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toMatch(/https?:\/\/(?!ipc\.localhost)/);
    expect(csp).toContain("object-src 'none'");
  });
});
