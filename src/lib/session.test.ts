import { describe, expect, it } from "vitest";
import { itemOfTab, readProjectState, writeProjectState } from "./session";

describe("T-UI-22 project state in settings.json (S-UI-16)", () => {
  it("reads a valid entry", () => {
    const raw = { "/p": { active: "Code", open: { Text: "text/a.md", Code: "code/src/m.py" } } };
    expect(readProjectState(raw, "/p")).toEqual({ state: { active: "Code", open: { Text: "text/a.md", Code: "code/src/m.py" } }, warnings: [] });
    expect(readProjectState(raw, "/other")).toEqual({ state: { active: null, open: {} }, warnings: [] });
    expect(readProjectState(undefined, "/p").warnings).toEqual([]);
  });
  it("drops invalid parts with warnings", () => {
    const raw = { "/p": { active: "Dark", open: { Text: "code/x.py", Bogus: "text/a", Code: "code/../x", Story: 5, Sheet: "sheet/a.csv" } } };
    const r = readProjectState(raw, "/p");
    expect(r.state).toEqual({ active: null, open: { Sheet: "sheet/a.csv" } });
    expect(r.warnings).toHaveLength(5);
    expect(readProjectState([1], "/p").warnings).toHaveLength(1);
    expect(readProjectState({ "/p": "x" }, "/p").warnings).toHaveLength(1);
    expect(readProjectState({ "/p": { open: [] } }, "/p").warnings).toHaveLength(1);
  });
  it("itemOfTab: inside the tab folder, plain segments", () => {
    expect(itemOfTab("Text", "text/a.md")).toBe(true);
    for (const bad of ["text", "text/", "story/a.md", "text/./a", "text/a\\b", "/text/a", 3]) expect(itemOfTab("Text", bad), String(bad)).toBe(false);
  });
  it("write sets the root and keeps only recent projects", () => {
    const raw = { "/a": { active: "Text", open: {} }, "/old": { active: "Story", open: {} }, "/b": "junk" };
    const w = writeProjectState(raw, "/p", { active: "Code", open: { Code: "code/x.py" } }, ["/p", "/a", "/b"]);
    expect(Object.keys(w).sort()).toEqual(["/a", "/p"]);
    expect(w["/p"]).toEqual({ active: "Code", open: { Code: "code/x.py" } });
    expect(writeProjectState("bad", "/p", { active: null, open: {} }, ["/p"])).toEqual({ "/p": { active: null, open: {} } });
  });
});
