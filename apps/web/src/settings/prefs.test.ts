import { beforeEach, describe, expect, it } from "vitest";

// Tests run without a browser: a small stand in for localStorage is enough.
const store = new Map<string, string>();
Object.assign(globalThis, {
  window: {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
      clear: () => store.clear(),
    },
    addEventListener: () => {},
  },
});
const { DEFAULT_TYPING, exportPrefs, importPrefs, prefs, resetTyping, setPref } = await import(
  "./prefs.js"
);

describe("typing settings", () => {
  beforeEach(() => window.localStorage.clear());

  it("starts from the defaults", () => {
    expect(prefs()).toMatchObject(DEFAULT_TYPING);
  });

  it("ignores a stored value the setting doesn't allow", () => {
    window.localStorage.setItem(
      "peckless.prefs.v1",
      JSON.stringify({ caret: "triangle", backspace: "never", paceWpm: 9000 }),
    );
    expect(prefs()).toMatchObject({ caret: "line", backspace: "never", paceWpm: 60 });
  });

  it("exports, resets and imports back the same choices", () => {
    setPref("caret", "block");
    setPref("stopOnError", true);
    setPref("targetWpm", 90);
    const file = exportPrefs();
    resetTyping();
    expect(prefs()).toMatchObject({ caret: "line", stopOnError: false, targetWpm: 90 });
    expect(importPrefs(file)).toBeGreaterThan(10);
    expect(prefs()).toMatchObject({ caret: "block", stopOnError: true, targetWpm: 90 });
  });

  it("refuses a file with nothing it knows", () => {
    expect(() => importPrefs(JSON.stringify({ theme: "neon" }))).toThrow();
  });
});
