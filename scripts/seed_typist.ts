/**
 * Gives an account four months of practice from a simulated typist, for
 * screenshots, demo clips and working on the Stats page.
 *
 *   DATABASE_URL=... pnpm exec tsx scripts/seed_typist.ts <email>
 *
 * Nothing here is a mockup of the numbers. The typist is a set of rules
 * (speed that grows with practice, ring fingers covering for pinkies that
 * aren't used yet, slips when one finger types twice, slower mornings, a
 * warm up, a touch typing course taken in Learn on some mornings), every
 * run is a list of keystroke
 * events, and each one goes through the same scoring, skill, model and
 * summary code as a run typed in the app. Only the hands are simulated.
 * Never run it against production.
 */
import pg from "pg";
import {
  applyLesson,
  applySession,
  cleanGaps,
  createRandom,
  describe as describeKey,
  emptyModel,
  emptyProfile,
  emptyTouch,
  FEATURES,
  histogram,
  keyOutcomes,
  lessonText,
  replaySession,
  rhythmOf,
  runDetail,
  type SessionEvent,
  type SessionState,
  type SkillProfile,
  speedTimeline,
  summarizeErrors,
  summarizeSession,
  type TouchState,
  type TypistModel,
  thirdsOf,
  trainModel,
  WORDS,
  wordOutcomes,
} from "../packages/core/src/index.js";
import { fingerFor, keyPosition } from "../packages/core/src/layout.js";
import { COMMON, FAMILIAR } from "../packages/core/src/words/common.js";

const email = process.argv[2];
const url = process.env.DATABASE_URL;
if (!email || !url) throw new Error("usage: DATABASE_URL=... tsx scripts/seed_typist.ts <email>");
if (/neon\.tech/.test(url)) throw new Error("refusing to seed a hosted database");

const random = createRandom(2026);

/**
 * This typist hasn't learned to use the pinkies yet: the ring fingers
 * cover their keys, as many self taught typists do. It shapes which pairs
 * are slow; the app never claims to know which finger typed what.
 */
function actualFinger(char: string): string {
  const finger = fingerFor(char) ?? "";
  return finger.replace("pinky", "ring finger");
}

/** A finger typing two different keys in a row has to travel. */
function sameFingerTravel(prev: string | undefined, char: string): number | null {
  if (prev === undefined || prev === char || prev === " " || char === " ") return null;
  if (actualFinger(prev) !== actualFinger(char)) return null;
  const p = keyPosition(prev);
  const q = keyPosition(char);
  return p && q ? Math.hypot(p.column - q.column, p.row - q.row) : 1;
}
const feature = (id: string) => FEATURES.findIndex((item) => item.id === id);
const LETTERS = "abcdefghijklmnopqrstuvwxyz";

/** A normal draw, for the spread of key gaps. */
function normal(): number {
  const u = Math.max(1e-9, random());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}

/** Speed this typist has reached after some minutes of practice. */
const skillWpm = (minutes: number) => 32 * (1 + minutes / 2) ** 0.2;

/** The keystrokes of one run, from the typist's habits. */
function typeRun(
  target: string,
  context: { wpm: number; durationMs: number | null; slowness: number; care?: number },
): SessionEvent[] {
  const events: SessionEvent[] = [];
  const baseMs = 60_000 / (context.wpm * 5);
  let at = baseMs;
  let prev: string | undefined;
  let afterSlip = false;
  // A timed run's clock starts at the first key, as it does in the app.
  const firstAt = baseMs;
  const limit = firstAt + (context.durationMs ?? Number.POSITIVE_INFINITY);
  for (const char of target) {
    const progress = at / (context.durationMs ?? 30_000);
    const x = describeKey(prev, char, { progress, afterSlip });
    const has = (id: string) => (x[feature(id)] ?? 0) > 0;
    const travel = sameFingerTravel(prev, char);
    let gap =
      (prev === undefined ? 0 : 1) *
      baseMs *
      context.slowness *
      (travel === null ? 1 : 1.3 + 0.15 * travel) *
      (has("rowJump2") ? 1.3 : 1) *
      (/[qazp;/]/.test(char) ? 1.12 : 1) *
      (has("wordStart") ? 1.1 : 1) *
      (has("late") ? 1.04 : 1) *
      Math.exp(0.28 * normal());
    // Now and then a real pause, to look up or think.
    if (random() < 0.025) gap += 300 + random() * 500;
    at += gap;
    if (at > limit) break;
    const slipChance =
      0.022 * (travel === null ? 1 : 2.5) * (has("late") ? 1.2 : 1) * (context.care ?? 1);
    afterSlip = false;
    if (char !== " " && random() < slipChance) {
      afterSlip = true;
      const wrong = LETTERS[Math.floor(random() * LETTERS.length)] ?? "q";
      events.push({ type: "insert", char: wrong === char ? "q" : wrong, at });
      if (random() < 0.7) {
        at += 220 + random() * 120;
        events.push({ type: "backspace", at });
        at += baseMs;
        events.push({ type: "insert", char, at });
      }
    } else {
      events.push({ type: "insert", char, at });
    }
    prev = char;
  }
  if (context.durationMs !== null)
    events.push({ type: "tick", at: firstAt + context.durationMs + 5 });
  return events;
}

function words(count: number): string {
  return Array.from(
    { length: count },
    () => WORDS[Math.floor(random() * WORDS.length)] ?? "the",
  ).join(" ");
}

/** What the app saves with a run (apps/web/src/practice/clock.ts). */
function saved(state: SessionState) {
  const timeline = speedTimeline(state);
  const detail = runDetail(state);
  return {
    ...summarizeSession(state),
    durationMs: state.durationMs,
    perSecond: detail && { wpm: detail.wpm, raw: detail.raw, slips: detail.slips },
    consistency: detail?.consistency ?? null,
    chars: detail?.chars ?? null,
    timerResolutionMs: 0.1,
    keys: keyOutcomes(state),
    words: wordOutcomes(state),
    errorKinds: Object.fromEntries(summarizeErrors(state).map((item) => [item.kind, item.count])),
    thirds: thirdsOf(timeline),
    peakWpm: timeline.points.length ? Math.max(...timeline.points.map((point) => point.wpm)) : null,
    evenness: rhythmOf(state).evenness,
    gaps: histogram(
      cleanGaps(state).map((gap) => gap.ms),
      0,
      600,
      20,
    ),
  };
}

const client = new pg.Client({ connectionString: url });
await client.connect();
const user = await client.query<{ id: string }>(`select id from "user" where email = $1`, [email]);
const userId = user.rows[0]?.id;
if (!userId) throw new Error(`no account for ${email}`);

let profile: SkillProfile = emptyProfile();
let model: TypistModel = emptyModel();
let practiced = 0;
let touch: TouchState = emptyTouch();
let lessonsTaken = 0;
const lessonWords = { common: COMMON, familiar: FAMILIAR };
/** Touch typing speed after some Learn lessons: slow at first, as it is. */
const touchWpm = (lessons: number) => 16 + 34 * (1 - Math.exp(-lessons / 45));
const runs: { finishedAt: string; mode: string; summary: unknown }[] = [];
const today = new Date();
today.setHours(0, 0, 0, 0);

for (let day = 119; day >= 0; day--) {
  if (day > 0 && random() < 0.22) continue;
  const evening = random() < 0.6;
  const start = new Date(today.getTime() - day * 86_400_000);
  start.setHours(evening ? 19 + Math.floor(random() * 3) : 7 + Math.floor(random() * 3));
  start.setMinutes(Math.floor(random() * 50));
  const count = 2 + Math.floor(random() * 4);
  let clock = start.getTime();
  // Most mornings in the last three months start with a few Learn lessons.
  if (day <= 90 && random() < 0.85) {
    const lessons = 2 + Math.floor(random() * 4);
    for (let lesson = 0; lesson < lessons; lesson++) {
      const plan = lessonText(touch, lessonWords, random, { targetWpm: 35 });
      const state = replaySession(
        { target: plan.text, durationMs: null },
        // Learn is slower and more careful: eyes off the keys, a third of the slips.
        typeRun(plan.text, {
          wpm: touchWpm(lessonsTaken),
          durationMs: null,
          slowness: 1,
          care: 0.3,
        }),
      );
      const elapsed = (state.endedAt ?? 0) - (state.startedAt ?? 0);
      clock += elapsed + 15_000 + random() * 30_000;
      practiced += elapsed / 60_000;
      touch = applyLesson(touch, state, clock, lessonWords, 35).state;
      lessonsTaken++;
      runs.push({
        finishedAt: new Date(clock).toISOString(),
        mode: "learn",
        summary: saved(state),
      });
    }
  }
  for (let place = 0; place < count; place++) {
    const drill = place > 0 && random() < 0.25;
    const warm = place === 0 ? 1.08 : place === 1 ? 1.03 : 1;
    const slowness = warm * (evening ? 0.95 : 1.02);
    // Mostly 30 seconds, with some short sprints and some longer runs.
    const pick = random();
    const durationMs = drill ? null : pick < 0.12 ? 15_000 : pick < 0.25 ? 60_000 : 30_000;
    const target = drill ? words(40) : words(Math.ceil(((durationMs ?? 30_000) / 1000) * 4) + 20);
    const state = replaySession(
      { target, durationMs },
      typeRun(target, { wpm: skillWpm(practiced), durationMs, slowness }),
    );
    const elapsed = (state.endedAt ?? 0) - (state.startedAt ?? 0);
    clock += elapsed + 40_000 + random() * 90_000;
    practiced += elapsed / 60_000;
    profile = applySession(profile, state, clock);
    model = trainModel(model, state);
    runs.push({
      finishedAt: new Date(clock).toISOString(),
      mode: drill ? "drill" : "flow",
      summary: saved(state),
    });
  }
}

await client.query("begin");
await client.query("delete from run where user_id = $1", [userId]);
for (const run of runs) {
  await client.query(
    "insert into run (user_id, finished_at, mode, summary) values ($1, $2, $3, $4)",
    [userId, run.finishedAt, run.mode, JSON.stringify(run.summary)],
  );
}
for (const [kind, data] of [
  ["skills", profile],
  ["model", model],
  ["settings", { keepAll: true, theme: null, targetWpm: null, guide: null, beat: null }],
  ["learn", { touch, handsShown: true }],
] as const) {
  await client.query(
    `insert into user_data (user_id, kind, data, version) values ($1, $2, $3, 1)
     on conflict (user_id, kind) do update set data = excluded.data, version = user_data.version + 1, updated_at = now()`,
    [userId, kind, JSON.stringify(data)],
  );
}
await client.query("commit");
await client.end();
console.log(
  `${runs.length} runs, ${lessonsTaken} lessons, ${touch.keys.length} keys in Learn, ${Math.round(practiced)} minutes for ${email}`,
);
