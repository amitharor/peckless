import { describe, expect, it } from "vitest";
import { scrollChrome } from "./scroll.js";

describe("scrollChrome", () => {
  it("minimizes on a scroll down and expands on a scroll up", () => {
    let state = { minimized: false, y: 200 };
    state = scrollChrome(state, 260);
    expect(state.minimized).toBe(true);
    state = scrollChrome(state, 240);
    expect(state.minimized).toBe(false);
  });

  it("ignores small movements", () => {
    const state = scrollChrome({ minimized: true, y: 400 }, 404);
    expect(state).toEqual({ minimized: true, y: 400 });
  });

  it("is never minimized near the top", () => {
    expect(scrollChrome({ minimized: true, y: 300 }, 40).minimized).toBe(false);
  });
});
