/**
 * Regenerates the README screenshots and demo clips from the real app,
 * typed by a script. The whole session is recorded once through Chrome's
 * screencast; each clip is a stretch of those frames, turned into a GIF
 * with ffmpeg so it plays inline on GitHub.
 *
 *   pnpm build && pnpm capture [url]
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
const clip = (name, start, end = now(), speed = 1, fps = 14) =>
  clips.push({ name, start, end, speed, fps });

/** Turns one clip's frames into a GIF that loops, 960 px wide. */
function toGif({ name, start, end, speed, fps }) {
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
    "scale=960:-1:flags=lanczos",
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

/** Keys typed by the same finger, so this typist can stumble between them. */
const COLUMNS = ["qaz", "wsx", "edc", "rfvtgb", "yhnujm", "ik,", "ol.", "p;/"];
const column = (char) => COLUMNS.findIndex((keys) => keys.includes(char));
const sameFinger = (a, b) => a !== b && column(a) >= 0 && column(a) === column(b);

/**
 * Types like a person at about 70 WPM: uneven gaps, slower on far keys, and
 * a slip on every `every`th letter. With `habits`, slips come instead from
 * one finger typing two keys in a row, the habit the History page should
 * find. `pace` scales every gap, so a series of runs can get faster. Every
 * other slip is fixed with Backspace; the rest stand.
 */
async function typeLikeAPerson(
  target,
  { every = 0, limit = target.length, habits = false, pace = 1, seconds = Infinity } = {},
) {
  const stop = Date.now() + seconds * 1000;
  let letters = 0;
  let slips = 0;
  let previous;
  for (const char of target.slice(0, limit)) {
    if (Date.now() > stop) return;
    const stumble = sameFinger(previous, char);
    previous = char;
    await page.waitForTimeout(pace * (110 + next() * 90 + (SLOW.has(char) ? 140 : 0)));
    const slip = habits
      ? char !== " " && next() < (stumble ? 0.35 : 0.015)
      : char !== " " && every && ++letters % every === 0;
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

// 5. History needs a few weeks of evidence: nine more Flow runs, each a
// little faster, with one planted habit for the typing model to find.
for (let run = 0; run < 9; run++) {
  await page.getByRole("button", { name: "Flow", exact: true }).click();
  await text().locator("span").first().waitFor();
  const words = (await text().textContent()) ?? "";
  await typeLikeAPerson(words, { habits: true, pace: 1.15 - run * 0.05, seconds: 31 });
  await page.getByRole("region", { name: "Your result" }).waitFor({ timeout: 40_000 });
}
await page.getByRole("button", { name: "History" }).click();
await page.getByRole("heading", { name: "History", level: 1 }).waitFor();
await shot("history");
// A slow scroll through the whole report, for the demo clip.
await page.mouse.move(VIEWPORT.width / 2, VIEWPORT.height / 2);
const historyStarted = now();
await page.waitForTimeout(1500);
for (const id of ["progress", "habits", "fingers", "slips", "stamina"]) {
  await page.evaluate((section) => {
    document.getElementById(section)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, id);
  await page.waitForTimeout(2200);
}
// Scrolling repaints the whole screen, so fewer frames keep the file small.
clip("demo-history", historyStarted, now(), 1.2, 8);
await page.locator("#habits").scrollIntoViewIfNeeded();
await shot("history-model");

// 6. Settings: every choice beside a preview of what it changes.
await page.getByRole("button", { name: "Settings" }).click();
await page.getByRole("heading", { name: "Settings", level: 1 }).waitFor();
await shot("settings");

// 7. Learn: the course map, then the first lesson's first screens.
await page.getByRole("button", { name: "Learn", exact: true }).click();
await shot("learn");
const learnStarted = now();
await page.waitForTimeout(1200);
// Enter walks from the map through the lesson intro to its first screen.
const label = page.getByText("Lesson 1 · Find F");
while (!(await label.isVisible())) {
  await page.keyboard.press("Enter");
  await page.waitForTimeout(900);
}
await page.waitForTimeout(600);
await page.keyboard.press("f");
await page.getByRole("heading", { name: "You found it." }).waitFor();
await page.waitForTimeout(1400);
await page.keyboard.press("Enter");
const lesson = page.locator("[data-practice-text]").last();
await page.waitForTimeout(600);
const keys = (await lesson.textContent()) ?? "";
await typeLikeAPerson(keys);
await page.getByText(/\+\d+ XP/).waitFor();
await page.waitForTimeout(2200);
clip("demo-learn", learnStarted);

await screencast.send("Page.stopScreencast");
for (const each of clips) toGif(each);
rmSync(videoDir, { recursive: true, force: true });
await browser.close();
