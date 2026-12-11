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
    // Only the app's own origins (Windows: http(s)://tauri.localhost, S-FUN-43) and the IPC endpoint.
    expect(csp).not.toMatch(/https?:\/\/(?!(ipc|tauri)\.localhost[\s;])/);
    expect(csp).not.toContain("localhost:1420");
    expect(csp).toContain("object-src 'none'");
  });
});
