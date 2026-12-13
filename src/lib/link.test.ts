import { beforeEach, describe, expect, it, vi } from "vitest";

const core = vi.hoisted(() => ({ tauri: true, invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => core.tauri, invoke: core.invoke }));
import { linkOf, openLink } from "./link";

describe("T-LNK-01 preview links (S-FUN-54)", () => {
  beforeEach(() => { core.tauri = true; core.invoke.mockReset(); });

  it("forwards the raw href to open_link, null on success", async () => {
    core.invoke.mockResolvedValue(undefined);
    expect(await openLink("https://example.org/a?b#c")).toBeNull();
    expect(core.invoke).toHaveBeenCalledWith("open_link", { url: "https://example.org/a?b#c" });
  });
  it("words a refusal from the backend", async () => {
    core.invoke.mockRejectedValue("only http, https and mailto links are opened");
    expect(await openLink("story/a.md")).toBe("Link not opened: only http, https and mailto links are opened");
  });
  it("does not call the backend without href or outside Tauri", async () => {
    expect(await openLink(null)).toMatch(/no target/);
    expect(await openLink("")).toMatch(/no target/);
    core.tauri = false;
    expect(await openLink("https://example.org")).toMatch(/not running in the desktop app/);
    expect(core.invoke).not.toHaveBeenCalled();
  });
  it("finds the link around the click target", () => {
    const a = { tag: "a" } as unknown as Element;
    const inLink = { closest: (sel: string) => (sel === "a" ? a : null) };
    const outside = { closest: () => null };
    expect(linkOf(inLink)).toBe(a);
    expect(linkOf({ parentElement: inLink })).toBe(a); // text node inside the link
    expect(linkOf(outside)).toBeNull();
    expect(linkOf({ parentElement: null })).toBeNull();
    expect(linkOf(null)).toBeNull();
  });
});
