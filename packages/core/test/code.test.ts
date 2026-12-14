import { describe, expect, it } from "vitest";
import {
  CODE_LANGUAGES,
  codeLines,
  generateCode,
  replaySession,
  type SessionEvent,
  summarizeSession,
} from "../src/index.js";

describe("code practice", () => {
  it("only uses keys on a standard US keyboard", () => {
    for (const language of CODE_LANGUAGES) {
      for (const line of codeLines(language)) {
        expect(line, line).toMatch(/^[\x20-\x7e]+$/);
      }
    }
  });

  it("gives at least the length asked for, in single spaced whole lines", () => {
    for (const language of CODE_LANGUAGES) {
      const text = generateCode(language, 400, 7);
      expect(text.length).toBeGreaterThanOrEqual(399);
      expect(text).not.toMatch(/\s{2}|^\s|\s$/);
    }
  });

  it("is the same for the same seed and differs for another", () => {
    expect(generateCode("rust", 300, 1)).toBe(generateCode("rust", 300, 1));
    expect(generateCode("rust", 300, 1)).not.toBe(generateCode("rust", 300, 2));
  });

  it("scores a typed line exactly like any other text", () => {
    const target = "let x = a[0];";
    const events: SessionEvent[] = [...target].map((char, index) => ({
      type: "insert",
      char,
      at: index * 100,
    }));
    const summary = summarizeSession(replaySession({ target }, events));
    expect(summary.correctStanding).toBe(target.length);
    expect(summary.firstAttemptErrors).toBe(0);
  });
});
