import { describe, expect, it } from "vitest";
import { initialInputMode } from "./inputMode.js";
import { KEYBOARD_PX, keyboardOpen } from "./viewport.js";

describe("input mode", () => {
  it("is always physical with a mouse or trackpad", () => {
    expect(initialInputMode(false, null)).toBe("physical");
    expect(initialInputMode(false, "preview")).toBe("physical");
  });

  it("starts a touch screen in preview until it picks a physical keyboard", () => {
    expect(initialInputMode(true, null)).toBe("preview");
    expect(initialInputMode(true, "preview")).toBe("preview");
    expect(initialInputMode(true, "physical")).toBe("physical");
    expect(initialInputMode(true, "something else")).toBe("preview");
  });
});

describe("on screen keyboard", () => {
  const view = { typing: true, scale: 1, windowHeight: 850, visibleHeight: 500 };

  it("is open when the typing field has focus and the view shrank", () => {
    expect(keyboardOpen(view)).toBe(true);
  });

  it("ignores toolbars, pinch zoom and other fields", () => {
    expect(keyboardOpen({ ...view, visibleHeight: 850 - KEYBOARD_PX })).toBe(false);
    expect(keyboardOpen({ ...view, scale: 1.5 })).toBe(false);
    expect(keyboardOpen({ ...view, typing: false })).toBe(false);
  });
});
