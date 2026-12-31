import { describe, expect, it } from "vitest";
import { provesKeyboard } from "./keyboard.js";

const key = (value: string, more: Partial<KeyboardEvent> = {}) => ({
  key: value,
  isComposing: false,
  isTrusted: true,
  ...more,
});
const element = (tag: string, editable = false) => ({
  isContentEditable: editable,
  matches: (selector: string) => selector.split(", ").includes(tag),
});

describe("hardware keyboard", () => {
  it("is proved by a key press while nothing editable has focus", () => {
    expect(provesKeyboard(key("f"), element("body"))).toBe(true);
    expect(provesKeyboard(key("Enter"), element("button"))).toBe(true);
    expect(provesKeyboard(key("Shift"), element("body"))).toBe(true);
  });

  it("is not proved by typing in a field, where the on screen keyboard can be", () => {
    expect(provesKeyboard(key("f"), element("input"))).toBe(false);
    expect(provesKeyboard(key("f"), element("textarea"))).toBe(false);
    expect(provesKeyboard(key("f"), element("div", true))).toBe(false);
  });

  it("ignores synthetic, composing and unidentified keys", () => {
    expect(provesKeyboard(key("f", { isTrusted: false }), element("body"))).toBe(false);
    expect(provesKeyboard(key("f", { isComposing: true }), element("body"))).toBe(false);
    expect(provesKeyboard(key("Unidentified"), element("body"))).toBe(false);
    expect(provesKeyboard(key("Process"), element("body"))).toBe(false);
  });
});
