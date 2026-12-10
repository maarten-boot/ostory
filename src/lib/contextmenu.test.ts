import { describe, expect, it } from "vitest";
import { allowNativeMenu } from "./contextmenu";

describe("T-UI-19 context menu guard (S-UI-15)", () => {
  it("blocks on plain elements", () => {
    expect(allowNativeMenu([])).toBe(false);
    expect(allowNativeMenu([{ tagName: "DIV" }, { tagName: "BODY" }])).toBe(false);
    expect(allowNativeMenu([{ tagName: "BUTTON" }])).toBe(false);
    expect(allowNativeMenu([{ tagName: "INPUT", type: "checkbox" }])).toBe(false);
    expect(allowNativeMenu([{ tagName: "SELECT" }])).toBe(false);
  });
  it("allows in text fields and textareas", () => {
    expect(allowNativeMenu([{ tagName: "INPUT", type: "text" }])).toBe(true);
    expect(allowNativeMenu([{ tagName: "INPUT", type: "number" }])).toBe(true);
    expect(allowNativeMenu([{ tagName: "input" }])).toBe(true);
    expect(allowNativeMenu([{ tagName: "TEXTAREA" }])).toBe(true);
  });
  it("blocks read-only fields", () => {
    expect(allowNativeMenu([{ tagName: "INPUT", type: "text", readOnly: true }])).toBe(false);
    expect(allowNativeMenu([{ tagName: "TEXTAREA", readOnly: true }])).toBe(false);
  });
  it("allows inside contenteditable (CodeMirror, reached through the shadow root)", () => {
    expect(allowNativeMenu([{ tagName: "SPAN" }, { tagName: "DIV", isContentEditable: true }, { tagName: "DIV" }])).toBe(true);
  });
});
