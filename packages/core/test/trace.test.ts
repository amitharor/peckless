import { expect, it } from "vitest";
import {
  replaySession,
  type SessionEvent,
  type SessionOptions,
  type SessionSummary,
  summarizeSession,
} from "../src/index.js";
import recorded from "./fixtures/flow_trace.json" with { type: "json" };

interface Trace {
  readonly options: SessionOptions;
  readonly events: ReadonlyArray<SessionEvent>;
  readonly summary: SessionSummary;
}

/**
 * A 30 second Flow run recorded in Chrome by scripts/measure_latency.mjs:
 * every event the browser produced, with its own timestamp, and the summary
 * the app showed. Replaying it must give that summary back exactly.
 */
const trace = recorded as unknown as Trace;

it("replays a recorded browser session to the result the browser showed", () => {
  const state = replaySession(trace.options, trace.events);
  expect(state.status).toBe("finished");
  expect(state.finishReason).toBe("time");
  expect(summarizeSession(state)).toEqual(trace.summary);
  // The recording is a real run: mistakes, corrections and a full clock.
  expect(trace.summary.corrections).toBeGreaterThan(0);
  expect(trace.summary.firstAttemptErrors).toBeGreaterThan(trace.summary.corrections);
  expect(trace.summary.elapsedMs).toBe(30_000);
});
