// T-CI-01, T-CI-02, T-CI-04: workflow pinning rules (S-CI-01, S-CI-02, S-CI-05).
import { describe, expect, it } from "vitest";

// Vite raw imports (no @types/node needed).
const wfFiles = import.meta.glob<string>("../.github/workflows/*.{yml,yaml}", {
  query: "?raw",
  import: "default",
  eager: true,
});
const workflows = Object.entries(wfFiles).map(([file, text]) => ({ file, text }));
const depFiles = import.meta.glob<string>("../.github/dependabot.yml", {
  query: "?raw",
  import: "default",
  eager: true,
});

function usesLines() {
  const out: { file: string; line: string }[] = [];
  for (const { file, text } of workflows) {
    for (const line of text.split("\n")) {
      if (/^\s*(-\s+)?uses:/.test(line)) out.push({ file, line: line.trim() });
    }
  }
  return out;
}

describe("CI workflows", () => {
  it("T-CI-01: at least one workflow with uses: exists", () => {
    expect(workflows.length).toBeGreaterThan(0);
    expect(usesLines().length).toBeGreaterThan(0);
  });

  it("T-CI-01: every remote action pinned to a 40-hex commit SHA", () => {
    for (const { file, line } of usesLines()) {
      const ref = line.replace(/^(-\s+)?uses:\s*/, "").split(/\s/)[0].replace(/["']/g, "");
      if (ref.startsWith("./")) continue;
      expect(ref, `${file}: ${line}`).toMatch(/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/);
    }
  });

  it("T-CI-02: every pinned action has a # vX.Y.Z comment", () => {
    for (const { file, line } of usesLines()) {
      if (/uses:\s*["']?\.\//.test(line)) continue;
      expect(line, `${file}: ${line}`).toMatch(/@[0-9a-f]{40}\s+#\s*v\d+\.\d+\.\d+\b/);
    }
  });

  it("T-CI-04: dependabot covers github-actions, npm and cargo", () => {
    const dep = Object.values(depFiles)[0] ?? "";
    for (const eco of ["github-actions", "npm", "cargo"]) {
      expect(dep).toMatch(new RegExp(`package-ecosystem:\\s*${eco}\\b`));
    }
  });
});
