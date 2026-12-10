import { describe, expect, it } from "vitest";
import { addRecent, recentList, parentPath, visibleRows, type TreeNode } from "./project";

const n = (path: string, children?: TreeNode[]): TreeNode =>
  ({ name: path.split("/").pop()!, path, dir: !!children, children: children ?? [] });

describe("project helpers (S-FUN-33/34)", () => {
  it("T-PRJ-09 recent list: most recent first, no duplicates, capped, junk dropped", () => {
    expect(addRecent(undefined, "/a")).toEqual(["/a"]);
    expect(addRecent(["/b", "/a", 5], "/a")).toEqual(["/a", "/b"]);
    expect(addRecent(["/1", "/2", "/3"], "/4", 3)).toEqual(["/4", "/1", "/2"]);
    expect(recentList(["/a", "", 3, "/a", "/b"])).toEqual(["/a", "/b"]);
    expect(recentList("junk")).toEqual([]);
  });
  it("T-PRJ-10 visible rows follow expansion", () => {
    const tree = [n("story/a", [n("story/a/x.md"), n("story/a/sub", [n("story/a/sub/y.md")])]), n("story/z.md")];
    expect(visibleRows(tree, new Set()).map((r) => r.node.path)).toEqual(["story/a", "story/z.md"]);
    const open = visibleRows(tree, new Set(["story/a", "story/a/sub"]));
    expect(open.map((r) => [r.node.path, r.depth])).toEqual([
      ["story/a", 0], ["story/a/x.md", 1], ["story/a/sub", 1], ["story/a/sub/y.md", 2], ["story/z.md", 0],
    ]);
  });
  it("T-PRJ-10 parentPath stops at the kind folder", () => {
    expect(parentPath("story/a/b.md")).toBe("story/a");
    expect(parentPath("story/a")).toBeNull();
  });
});

import { newItemPath } from "./project";
describe("new item name (S-FUN-38)", () => {
  it("T-TXT-05 adds .md, keeps extension, rejects bad names", () => {
    expect(newItemPath("text", "notes")).toBe("text/notes.md");
    expect(newItemPath("code/src", "main.rs")).toBe("code/src/main.rs");
    for (const bad of ["", " ", "a/b", "..", ".hidden", "_order", "c:x", "a\\b", "x.names.toml"]) expect(newItemPath("text", bad)).toHaveProperty("error");
  });
});
