/**
 * Regenerates the README screenshots and demo clips from the real app,
 * typed by a script. The whole session is recorded once through Chrome's
 * screencast; each clip is a stretch of those frames, turned into a GIF
 * with ffmpeg so it plays inline on GitHub.
 *
 *   pnpm build && DATABASE_URL=<owner url> pnpm capture [url]
 *
 * Needs the app and API running (scripts/local_server.ts) and Chrome; set
 * CHROME_PATH if it is not at /usr/bin/google-chrome, and have ffmpeg on
 * the path. Every image is a real render, never a mockup, so the README can
 * not drift from the product.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const base = process.argv[2] ?? "http://localhost:4173";
const OUT = new URL("../docs/media/", import.meta.url).pathname;
const VIEWPORT = { width: 1440, height: 900 };

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome",
  args: ["--no-sandbox"],
});
const videoDir = mkdtempSync(join(tmpdir(), "peckless-video-"));
const context = await browser.newContext({ viewport: VIEWPORT, colorScheme: "light" });
const page = await context.newPage();
const recordingStarted = Date.now();
const now = () => (Date.now() - recordingStarted) / 1000;

// Chrome sends a frame whenever the screen changes; keep each with its time.
const frames = [];
const screencast = await context.newCDPSession(page);
screencast.on("Page.screencastFrame", ({ data, sessionId }) => {
  const file = join(videoDir, `${String(frames.length).padStart(6, "0")}.jpg`);
  writeFileSync(file, Buffer.from(data, "base64"));
  frames.push({ at: now(), file });
  screencast.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
});
await screencast.send("Page.startScreencast", {
  format: "jpeg",
  quality: 85,
  maxWidth: VIEWPORT.width,
  maxHeight: VIEWPORT.height,
});

/** Stretches of the recording to keep, in seconds, and how fast to play them. */
const clips = [];
const clip = (name, start, end = now(), speed = 1, fps = 14, width = 960) =>
  clips.push({ name, start, end, speed, fps, width });

/** Turns one clip's frames into a GIF that loops, 960 px wide. */
function toGif({ name, start, end, speed, fps, width }) {
  const before = frames.filter((frame) => frame.at <= start).at(-1);
  const inside = frames.filter((frame) => frame.at > start && frame.at <= end);
  const shown = before ? [{ ...before, at: start }, ...inside] : inside;
  // Each frame stays up until the next one, as ffmpeg's concat list says.
  const list = shown
    .map((frame, index) => {
      const until = shown[index + 1]?.at ?? end;
      return `file '${frame.file}'\nduration ${((until - frame.at) / speed).toFixed(3)}`;
    })
    .join("\n");
  const listFile = join(videoDir, `${name}.txt`);
  writeFileSync(listFile, `${list}\nfile '${shown.at(-1)?.file}'\n`);
  const filters = [
    `fps=${fps}`,
    `scale=${width}:-1:flags=lanczos`,
    "split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle",
  ].join(",");
  execFileSync("ffmpeg", [
    "-v",
    "error",
    "-y",
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    listFile,
    "-vf",
    filters,
    "-loop",
    "0",
    `${OUT}${name}.gif`,
  ]);
  console.log(`docs/media/${name}.gif`);
}
const text = () => page.locator("[data-practice-text]").first();
const shot = async (name) => {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}${name}.png` });
  console.log(`docs/media/${name}.png`);
};

/** A small seeded generator, so every capture types with the same rhythm. */
function random(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 2 ** 32;
    return state / 2 ** 32;
  };
}
const next = random(11);
/** Keys this scripted typist reaches for, as a real one would. */
const SLOW = new Set([..."bnyqxzvp"]);

/**
 * Types like a person at about 70 WPM: uneven gaps, slower on far keys, and
 * a slip on every `every`th letter. Every other slip is fixed with
 * Backspace; the rest stand. `seconds` stops typing once a timed run ends.
 */
async function typeLikeAPerson(
  target,
  { every = 0, limit = target.length, seconds = Infinity } = {},
) {
  const stop = Date.now() + seconds * 1000;
  let letters = 0;
  let slips = 0;
  for (const char of target.slice(0, limit)) {
    if (Date.now() > stop) return;
    await page.waitForTimeout(110 + next() * 90 + (SLOW.has(char) ? 140 : 0));
    const slip = char !== " " && every && ++letters % every === 0;
    if (slip) {
      await page.keyboard.type(char === "x" ? "z" : "x");
      if (++slips % 2 === 1) continue;
      await page.waitForTimeout(220);
      await page.keyboard.press("Backspace");
      await page.waitForTimeout(120);
    }
    await page.keyboard.type(char);
  }
}

await page.goto(base);
await text().locator("span").first().waitFor();

// 1. Flow, mid run: one fixed and one standing slip, the caret moving.
await page.waitForTimeout(800);
const flowStarted = now();
const flow = (await text().textContent()) ?? "";
await typeLikeAPerson(flow, { every: 13, limit: 34 });
await shot("typing");

// 2. Results: finish the same run, at a human pace with a few slips.
const rest = flow.slice(34);
await typeLikeAPerson(rest, { every: 29, seconds: 28 });
await page.getByRole("region", { name: "Your result" }).waitFor({ timeout: 40_000 });
await page.waitForTimeout(3500);
// The run at double speed, then the result it leads to.
clip("demo-flow", flowStarted, now(), 2);
await shot("results");

// 3. Drill: two warm up drills give it evidence, then it picks a weak spot.
for (let round = 0; round < 2; round++) {
  await page.getByRole("button", { name: "Drill", exact: true }).click();
  const drill = (await text().textContent()) ?? "";
  await typeLikeAPerson(drill, { every: 7 });
  await page.getByRole("region", { name: "Your result" }).waitFor();
}
const drillStarted = now();
await page.getByRole("button", { name: "Drill", exact: true }).click();
await page.getByRole("button", { name: "Finger guide" }).click();
await shot("drill");
await page.waitForTimeout(1200);
const drillText = (await text().textContent()) ?? "";
await typeLikeAPerson(drillText, { every: 11, limit: 60 });
await page.waitForTimeout(800);
clip("demo-drill", drillStarted);
await page.getByRole("button", { name: "Finger guide" }).click();

// 4. Code, mid run.
const codeStarted = now();
await page.getByRole("button", { name: "Code", exact: true }).click();
await page.waitForTimeout(600);
const code = (await text().textContent()) ?? "";
await typeLikeAPerson(code, { every: 17, limit: 44 });
await shot("code");
await typeLikeAPerson(code.slice(44), { every: 17, limit: 50 });
clip("demo-code", codeStarted, now(), 1.5);
await page.keyboard.press("Escape");

// 6. Settings: every choice beside a preview of what it changes.
await page.getByRole("button", { name: "Settings" }).click();
await page.getByRole("heading", { name: "Settings", level: 1 }).waitFor();
// The preview types itself; catch it mid line.
await page.waitForTimeout(2600);
await shot("settings");

// 7. Learn: hands first, then two lessons of real words from the home row.
await page.getByRole("button", { name: "Learn", exact: true }).click();
await page.getByRole("heading", { name: "Hands first." }).waitFor();
await page.waitForTimeout(400);
const learnStarted = now();
await page.waitForTimeout(1600);
await page.keyboard.press("f");
await page.waitForTimeout(500);
await page.keyboard.press("j");
const lessonWords = page.locator("[data-learn-text]");
await lessonWords.locator("span").first().waitFor();
await page.waitForTimeout(900);
await shot("learn");
for (let lesson = 0; lesson < 2; lesson++) {
  const words = (await lessonWords.textContent()) ?? "";
  await typeLikeAPerson(words);
  await page.getByText(/^Last lesson:/).waitFor();
  await page.waitForTimeout(1400);
}
clip("demo-learn", learnStarted);

await screencast.send("Page.stopScreencast");

// 8. Stats needs weeks of practice, which a script can't type in a few
// minutes. A fresh account gets a month from the simulated typist in
// scripts/seed_typist.ts: keystroke events run through the app's own
// scoring, skills and model code. Only the hands are simulated.
const owner = process.env.DATABASE_URL;
if (!owner) throw new Error("set DATABASE_URL (the database owner) so Stats can be seeded");
const statsContext = await browser.newContext({ viewport: VIEWPORT, colorScheme: "light" });
const stats = await statsContext.newPage();
await stats.goto(base);
const email = `demo-${Date.now()}@test.dev`;
await stats.evaluate(async (address) => {
  await fetch("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: address, password: "correct horse 1", name: "Demo Typist" }),
  });
}, email);
execFileSync("pnpm", ["exec", "tsx", "scripts/seed_typist.ts", email], {
  env: { ...process.env, DATABASE_URL: owner },
  stdio: "inherit",
});
const statsCast = await statsContext.newCDPSession(stats);
statsCast.on("Page.screencastFrame", ({ data, sessionId }) => {
  const file = join(videoDir, `${String(frames.length).padStart(6, "0")}.jpg`);
  writeFileSync(file, Buffer.from(data, "base64"));
  frames.push({ at: now(), file });
  statsCast.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
});
await stats.goto(`${base}/stats`);
await stats.getByRole("heading", { name: "Stats", level: 1 }).waitFor();
await stats.waitForTimeout(2500);
await statsCast.send("Page.startScreencast", {
  format: "jpeg",
  quality: 85,
  maxWidth: VIEWPORT.width,
  maxHeight: VIEWPORT.height,
});
const statsShot = async (name) => {
  await stats.waitForTimeout(400);
  await stats.screenshot({ path: `${OUT}${name}.png` });
  console.log(`docs/media/${name}.png`);
};
await statsShot("stats");
const statsStarted = now();
await stats.waitForTimeout(1800);
for (const id of ["progress", "race", "activity", "timing", "keys"]) {
  await stats.evaluate((section) => {
    document.getElementById(section)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, id);
  // Long enough for each chart to play its entrance.
  await stats.waitForTimeout(id === "race" ? 6000 : 3000);
}
// Scrolling repaints the whole screen, so fewer frames keep the file small.
clip("demo-stats", statsStarted, now(), 1.3, 7, 880);
await statsCast.send("Page.stopScreencast");
for (const [id, name] of [
  ["progress", "stats-progress"],
  ["race", "stats-race"],
  ["records", "stats-records"],
  ["touch", "stats-touch"],
  ["week", "stats-week"],
  ["words", "stats-words"],
  ["activity", "stats-activity"],
  ["habits", "stats-model"],
  ["pairs", "stats-pairs"],
  ["rhythm", "stats-rhythm"],
  ["keys", "stats-hands"],
]) {
  await stats.evaluate((section) => {
    document.getElementById(section)?.scrollIntoView({ block: "start" });
    // The hands sit under the keyboard, so show both.
    if (section === "keys") window.scrollBy(0, 330);
  }, id);
  // Charts animate in once, when seen: wait for them to land (the race runs ten seconds).
  await stats.waitForTimeout(id === "race" ? 10_600 : 3200);
  await statsShot(name);
}

// 9. The Lab, on the same seeded account: one round trained on a copy of
// that model, then a simulated typist's planted habits found.
await stats.goto(`${base}/lab`);
await stats.getByRole("heading", { name: "Lab", level: 1 }).waitFor();
await stats.waitForTimeout(1500);
await stats
  .getByRole("radiogroup", { name: "Start the model from" })
  .getByRole("radio", { name: "Yours" })
  .click();
await stats.locator("[data-lab-stage]").click();
const labText = (await stats.locator("[data-lab-text]").textContent()) ?? "";
await stats.keyboard.type(labText, { delay: 120 });
await stats.waitForTimeout(800);
for (const [id, name, action] of [
  ["train", "lab-train", null],
  ["planted", "lab-planted", "Watch it learn"],
]) {
  await stats.evaluate((section) => {
    // For a round, what it learned matters more than the words typed.
    const target =
      section === "train"
        ? document.querySelector("[data-lab-stage]")?.nextElementSibling
        : document.getElementById(section);
    target?.scrollIntoView({ block: "start" });
  }, id);
  if (action) {
    await stats.getByRole("button", { name: action }).click();
    // Twenty runs, a third of a second each, then the bars land.
    await stats.waitForTimeout(9000);
  } else {
    await stats.waitForTimeout(2500);
  }
  await statsShot(name);
}

for (const each of clips) toGif(each);
rmSync(videoDir, { recursive: true, force: true });
await browser.close();
