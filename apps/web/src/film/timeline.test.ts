import { describe, expect, it } from "vitest";
import { TAKE } from "./take.js";
import {
  bezier,
  CARDS,
  cardAt,
  chipAt,
  END_CARD,
  focusAt,
  panelAt,
  ringAt,
  typedAt,
} from "./timeline.js";

describe("the film's timeline", () => {
  it("eases like the CSS curve it copies", () => {
    const linear = bezier(0, 0, 1, 1);
    expect(linear(0.3)).toBeCloseTo(0.3, 3);
    const ease = bezier(0.2, 0.9, 0.25, 1.2);
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    expect(ease(0.5)).toBeGreaterThan(1);
  });

  it("replays the opening slip from the logged keystrokes", () => {
    expect(typedAt(0)).toMatchObject({ text: "", slips: 0 });
    expect(typedAt(0.45)).toMatchObject({ text: "teh", bad: false });
    expect(typedAt(0.55)).toMatchObject({ text: "teh", bad: true, slips: 1 });
    expect(typedAt(1.2)).toMatchObject({ text: "the", bad: false, slips: 1 });
    expect(typedAt(2.9)).toMatchObject({ text: "teh", bad: true, slips: 3 });
  });

  it("shows exactly one card at a time, except while one lifts off the footage", () => {
    for (let t = 0; t < 32.5; t += 0.05) {
      const shown = CARDS.filter((c) => {
        const { shown, lifted } = cardAt(t, c);
        return shown && lifted < 1;
      });
      expect(shown.length, `at ${t.toFixed(2)} s`).toBeLessThanOrEqual(1);
    }
    expect(CARDS.filter((c) => cardAt(8, c).shown)).toEqual([]);
    expect(CARDS.find((c) => c.card === "end")?.on).toBe(END_CARD);
  });

  it("puts each number on screen only between its slide in and the next card", () => {
    expect(panelAt(13)).toBeNull();
    expect(panelAt(14)?.panel.to).toBe(TAKE.panels[0]?.to);
    // The second number replaces the first without sliding in again.
    expect(panelAt(17)).toMatchObject({
      panel: { to: TAKE.panels[1]?.to },
      slidIn: TAKE.panels[0]?.t,
    });
    expect(panelAt(19.5)).toBeNull();
    expect(panelAt(21)?.slidIn).toBe(TAKE.panels[2]?.t);
    expect(panelAt(24)).toBeNull();
  });

  it("captions and rings come and go on the logged times", () => {
    expect(chipAt(6)).toBeNull();
    expect(chipAt(7)?.text).toBe("Every key, timed");
    expect(chipAt(11)).toBeNull();
    expect(chipAt(30)).toBeNull();
    expect(ringAt(8.3)?.x).toBe(600);
    expect(ringAt(9)).toBeNull();
  });

  it("on a phone, moves where it looks only while a card covers the footage", () => {
    for (let t = 0; t < END_CARD; t += 0.05) {
      if (Math.abs(focusAt(t) - focusAt(t - 0.05)) < 1e-9) continue;
      const covered = CARDS.some((c) => {
        const { shown, lifted } = cardAt(t, c);
        return shown && lifted < 1;
      });
      // The cut to the result screen is a cut in the footage itself.
      expect(covered || Math.abs(t - 9.9) < 0.06, `focus moved at ${t.toFixed(2)} s`).toBe(true);
    }
  });
});
