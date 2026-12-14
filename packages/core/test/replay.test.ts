import { expect, test } from "vitest";
import {
  createRandom,
  createSession,
  reduceSession,
  replaySession,
  type SessionEvent,
} from "../src/index.js";

test("live edits and replay agree across corrections and expiration", () => {
  for (let seed = 1; seed <= 100; seed++) {
    const random = createRandom(seed);
    const options = { target: "test ".repeat(50), durationMs: 5000 };
    const events: SessionEvent[] = [];
    let state = createSession(options);
    for (let at = 0; at < 7000; at += 100) {
      const event: SessionEvent =
        random() < 0.25 ? { type: "backspace", at } : { type: "insert", char: "t", at };
      events.push(event);
      state = reduceSession(state, event);
    }
    expect(replaySession(options, events)).toEqual(state);
    expect(state.status).toBe("finished");
  }
});
