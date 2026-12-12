import { describe, expect, it } from "vitest";
import conf from "../../src-tauri/tauri.conf.json";
import win from "../../src-tauri/tauri.windows.conf.json";

const directive = (csp: string, name: string) =>
  csp.split(";").map((d) => d.trim()).find((d) => d.startsWith(name + " ")) ?? "";

describe("tauri.conf.json", () => {
  it("T-HARD-04 identifier fixed (S-FUN-28)", () => {
    expect(conf.identifier).toBe("io.github.maarten-boot.ostory");
  });
  it("T-HARD-02 production CSP (all platforms): no unsafe-inline, no remote origins, own frames only", () => {
    for (const csp of [conf.app.security.csp, win.app.security.csp]) {
      expect(csp).not.toContain("unsafe-inline");
      // S-FUN-44: WebAssembly compile allowed ('wasm-unsafe-eval'), JavaScript eval never ('unsafe-eval').
      expect(csp).not.toContain("'unsafe-eval'");
      // Only the IPC endpoint and Windows' own app origin http://tauri.localhost (S-FUN-43); never the dev server.
      expect(csp).not.toMatch(/https?:\/\/(?!(ipc|tauri)\.localhost[\s;])/);
      expect(csp).not.toContain("https://tauri.localhost");
      expect(csp).not.toContain("localhost:1420");
      expect(csp).toContain("object-src 'none'");
      expect(directive(csp, "frame-src")).toBe("frame-src 'self'");
      expect(directive(csp, "frame-ancestors")).toBe("frame-ancestors 'self'");
      // S-FUN-49: D2's Worker comes from a Blob URL in the diagram frame, which is also under this policy.
      expect(directive(csp, "worker-src")).toBe("worker-src blob:");
    }
    expect(directive(conf.app.security.devCsp, "worker-src")).toBe("worker-src blob:");
    // C5-06: each platform names only its own app origin in script-src.
    expect(directive(conf.app.security.csp, "script-src")).toBe("script-src 'self' tauri://localhost 'wasm-unsafe-eval'");
    expect(directive(win.app.security.csp, "script-src")).toBe("script-src 'self' http://tauri.localhost 'wasm-unsafe-eval'");
    // C6-17: dev policy (Vite dev server) — WebAssembly yes, JavaScript eval never.
    const dev = conf.app.security.devCsp;
    expect(directive(dev, "script-src")).toBe("script-src 'self' http://localhost:1420 'wasm-unsafe-eval'");
    expect(dev).not.toContain("'unsafe-eval'");
    // Windows file differs from the base only in script-src.
    expect(win.app.security.csp.replace("http://tauri.localhost", "tauri://localhost")).toBe(conf.app.security.csp);
  });
});
