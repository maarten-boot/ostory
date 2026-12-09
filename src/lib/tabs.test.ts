import { describe, expect, it } from "vitest";
import { DEFAULT_ORDER, moveTab, normalize, setHidden, shiftTab, visibleTabs } from "./tabs";

describe("tabs (S-UI-06..10)", () => {
  it("T-UI-11 default order Story, Text, Picture, Sheet, Code", () => {
    expect(DEFAULT_ORDER).toEqual(["Story", "Text", "Picture", "Sheet", "Code"]);
    expect(normalize(undefined)).toEqual({ config: { order: DEFAULT_ORDER, hidden: [] }, warnings: [] });
  });
  it("T-UI-07 config order applied", () => {
    const { config, warnings } = normalize({ order: ["Code", "Story", "Text", "Picture", "Sheet"] });
    expect(config.order).toEqual(["Code", "Story", "Text", "Picture", "Sheet"]);
    expect(warnings).toEqual([]);
  });
  it("T-UI-12 unknown/duplicate ignored, missing appended, warnings", () => {
    const { config, warnings } = normalize({ order: ["Code", "Bogus", "Code", "Story"] });
    expect(config.order).toEqual(["Code", "Story", "Text", "Picture", "Sheet"]);
    expect(warnings).toHaveLength(5);
  });
  it("T-UI-12 non-list order → default + warning", () => {
    const r = normalize({ order: "Code" });
    expect(r.config.order).toEqual(DEFAULT_ORDER);
    expect(r.warnings).toHaveLength(1);
  });
  it("T-UI-09/10 hide tabs, Story cannot be hidden", () => {
    const r = normalize({ hidden: ["Sheet", "Story", "Nope"] });
    expect(r.config.hidden).toEqual(["Sheet"]);
    expect(r.warnings).toHaveLength(2);
    expect(visibleTabs(r.config)).toEqual(["Story", "Text", "Picture", "Code"]);
    expect(setHidden(r.config, "Story", true)).toBe(r.config);
    expect(setHidden(r.config, "Sheet", false).hidden).toEqual([]);
  });
  it("T-UI-08 drag move and keyboard shift", () => {
    expect(moveTab(DEFAULT_ORDER, "Code", "Story")).toEqual(["Code", "Story", "Text", "Picture", "Sheet"]);
    expect(moveTab(DEFAULT_ORDER, "Story", "Sheet")).toEqual(["Text", "Picture", "Sheet", "Story", "Code"]);
    expect(shiftTab(DEFAULT_ORDER, "Text", -1)).toEqual(["Text", "Story", "Picture", "Sheet", "Code"]);
    expect(shiftTab(DEFAULT_ORDER, "Story", -1)).toBe(DEFAULT_ORDER);
  });
});
