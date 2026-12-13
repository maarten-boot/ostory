import { describe, expect, it } from "vitest";
import { addRecent, recentList, parentPath, visibleRows, newProjectFolder, dialogStart, archiveTarget, exportName, exportDefaultPath, isArchive, type TreeNode } from "./project";

/** Folder-only item when `children` given, else a file item. */
const n = (path: string, children?: TreeNode[]): TreeNode =>
  ({ name: path.split("/").pop()!, path, dir: !!children, file: !children, folder: children ? path : null, children: children ?? [] });
/** Zim-style item: file `path` with sub-items in `folder`. */
const both = (path: string, folder: string, children: TreeNode[]): TreeNode =>
  ({ name: path.split("/").pop()!, path, dir: true, file: true, folder, children });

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

import { ancestorPaths, parentNodePath, siblingFolder, subFolder } from "./project";
describe("T-TREE-01 Zim-style item tree (S-FUN-56)", () => {
  const tree = [
    both("story/Book.md", "story/Book", [
      both("story/Book/Ch1.md", "story/Book/Ch1", [n("story/Book/Ch1/p1.md")]),
      n("story/Book/Part", [n("story/Book/Part/x.md")]),
    ]),
    n("story/solo.md"),
  ];
  it("ancestors and parent go through the items' folders", () => {
    expect(ancestorPaths(tree, "story/Book/Ch1/p1.md")).toEqual(["story/Book.md", "story/Book/Ch1.md"]);
    expect(ancestorPaths(tree, "story/Book/Part/x.md")).toEqual(["story/Book.md", "story/Book/Part"]);
    expect(ancestorPaths(tree, "story/solo.md")).toEqual([]);
    expect(ancestorPaths(tree, "story/new/unknown.md")).toEqual([]);
    expect(parentNodePath(tree, "story/Book/Ch1.md")).toBe("story/Book.md");
    expect(parentNodePath(tree, "story/Book.md")).toBeNull();
  });
  it("new item: same level as the selection, or the tab folder", () => {
    expect(siblingFolder(tree[0].children[0], "story")).toBe("story/Book");
    expect(siblingFolder(tree[0].children[1], "story")).toBe("story/Book"); // folder-only item: next to it
    expect(siblingFolder(null, "story")).toBe("story");
  });
  it("new sub-item: the item's folder, or <name without extension> next to its file", () => {
    expect(subFolder(tree[0])).toBe("story/Book");
    expect(subFolder(tree[0].children[1])).toBe("story/Book/Part");
    expect(subFolder(tree[1])).toBe("story/solo");
    expect(subFolder(n("code/a.b.py"))).toBe("code/a.b");
    expect(subFolder(n("code/Makefile"))).toHaveProperty("error");
    expect(subFolder(n("code/.env"))).toHaveProperty("error");
  });
});

import { countSubItems, deleteQuestion, isAtOrBelow } from "./project";
describe("T-DEL-01 delete helpers (S-FUN-57)", () => {
  const ch = both("story/Book/Ch1.md", "story/Book/Ch1", [n("story/Book/Ch1/p1.md"), n("story/Book/Ch1/p2.md")]);
  const book = both("story/Book.md", "story/Book", [ch]);
  it("counts sub-items on all levels and words the question", () => {
    expect(countSubItems(book)).toBe(3);
    expect(deleteQuestion(book)).toBe("Move “Book.md” to the trash? Its 3 sub-items go with it.");
    expect(deleteQuestion(n("story/Book/Ch1/p1.md"))).toBe("Move “p1.md” to the trash?");
    expect(deleteQuestion(both("story/x.md", "story/x", [n("story/x/y.md")]))).toContain("Its 1 sub-item goes with it.");
  });
  it("knows what goes with an item", () => {
    expect(isAtOrBelow(book, "story/Book.md")).toBe(true);
    expect(isAtOrBelow(book, "story/Book/Ch1/p2.md")).toBe(true);
    expect(isAtOrBelow(book, "story/Bookmarks.md")).toBe(false);
    expect(isAtOrBelow(book, "story/Book2/x.md")).toBe(false);
    expect(isAtOrBelow(n("story/a.md"), "story/a/x.md")).toBe(false);
    expect(isAtOrBelow(book, null)).toBe(false);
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

describe("T-PRJ-11 new project folder from parent + name (S-FUN-34)", () => {
  it("joins with the parent's separator and makes a safe folder name", () => {
    expect(newProjectFolder("/home/u/stories", "My Story")).toBe("/home/u/stories/My-Story");
    expect(newProjectFolder("/home/u/stories/", "a/b:c")).toBe("/home/u/stories/a-b-c");
    expect(newProjectFolder("/", "x")).toBe("/x");
    expect(newProjectFolder("C:\\Users\\u", "Plan")).toBe("C:\\Users\\u\\Plan");
    expect(newProjectFolder("C:\\", "Plan")).toBe("C:\\Plan");
  });
  it("empty or only-dots name → new-story", () => {
    expect(newProjectFolder("/p", "")).toBe("/p/new-story");
    expect(newProjectFolder("/p", " .. ")).toBe("/p/new-story");
    expect(newProjectFolder("/p", ".hidden.")).toBe("/p/hidden");
  });
});

describe("T-PRJ-11 Windows device names, dialog start folder (C4-02, C4-04)", () => {
  it("device names get a trailing -", () => {
    expect(newProjectFolder("C:\\p", "CON")).toBe("C:\\p\\CON-");
    expect(newProjectFolder("/p", "com1.txt")).toBe("/p/com1.txt-");
    expect(newProjectFolder("/p", "console")).toBe("/p/console");
  });
  it("dialogStart: only absolute paths; parent for New", () => {
    expect(dialogStart("~/stories/x", false)).toBeUndefined();
    expect(dialogStart("rel/x", true)).toBeUndefined();
    expect(dialogStart("/home/u/x", false)).toBe("/home/u/x");
    expect(dialogStart("/home/u/x/", true)).toBe("/home/u");
    expect(dialogStart("/x", true)).toBe("/");
    expect(dialogStart("C:\\Users\\x", true)).toBe("C:\\Users");
    expect(dialogStart("C:\\x", true)).toBe("C:\\");
    expect(dialogStart("\\\\srv\\share\\x", true)).toBe("\\\\srv\\share");
  });
});

describe("T-ARC-01 archive helpers (S-FUN-55)", () => {
  it("archive target gets .zip unless it has an archive extension", () => {
    expect(archiveTarget("/a/b.zip")).toBe("/a/b.zip");
    expect(archiveTarget("/a/b.TAR.GZ")).toBe("/a/b.TAR.GZ");
    expect(archiveTarget("C:\\x\\b.tgz")).toBe("C:\\x\\b.tgz");
    expect(archiveTarget("/a/b")).toBe("/a/b.zip");
    expect(archiveTarget("/a/b.tar")).toBe("/a/b.tar.zip");
  });
  it("export name from the project folder", () => {
    expect(exportName("/home/u/stories/My Story/")).toBe("My Story.zip");
    expect(exportName("C:\\stories\\x")).toBe("x.zip");
    expect(exportName("/")).toBe("story.zip");
  });
  it("export default path is next to the project folder", () => {
    expect(exportDefaultPath("/home/u/stories/My Story")).toBe("/home/u/stories/My Story.zip");
    expect(exportDefaultPath("C:\\s\\x\\")).toBe("C:\\s\\x.zip");
    expect(exportDefaultPath("x")).toBe("x.zip");
  });
  it("recognises archives", () => {
    expect(isArchive("a.tgz")).toBe(true);
    expect(isArchive("a.tar")).toBe(false);
  });
});
