import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it("gives overlapping tabs separate writer IDs and reuses the released slot", async () => {
  const held = new Set<string>();
  const stored = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, id: string) => stored.set(key, id),
    },
  });
  vi.stubGlobal("navigator", {
    locks: {
      request: async (
        key: string,
        _options: unknown,
        callback: (lock: object | null) => unknown,
      ) => {
        if (held.has(key)) return callback(null);
        held.add(key);
        return callback({});
      },
    },
  });

  const a = await import("./learnWriter.js");
  await a.prepareLearnWriter();
  vi.resetModules();
  const b = await import("./learnWriter.js");
  await b.prepareLearnWriter();
  expect(b.learnWriter()).not.toBe(a.learnWriter());
  expect(held.size).toBe(2);

  held.delete("peckless.learn.writer.0");
  vi.resetModules();
  const c = await import("./learnWriter.js");
  await c.prepareLearnWriter();
  expect(c.learnWriter()).toBe(a.learnWriter());
});
