/**
 * Regenerates the README screenshots from the real app, typed by a script.
 *
 *   pnpm build && pnpm capture [url]
 *
 * Needs the app and API running (scripts/local_server.ts) and Chrome; set
 * CHROME_PATH if it is not at /usr/bin/google-chrome. Every image is a real
 * render, never a mockup, so the README can not drift from the product.
 */
import { chromium } from "@playwright/test";

const base = process.argv[2] ?? "http://localhost:4173";
const OUT = new URL("../docs/media/", import.meta.url).pathname;
const VIEWPORT = { width: 1440, height: 900 };

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome",
  args: ["--no-sandbox"],
});
const context = await browser.newContext({ viewport: VIEWPORT, colorScheme: "light" });
const page = await context.newPage();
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
const flow = (await text().textContent()) ?? "";
await typeLikeAPerson(flow, { every: 13, limit: 34 });
await shot("typing");

// 2. Results: finish the same run, at a human pace with a few slips.
const rest = flow.slice(34);
await typeLikeAPerson(rest, { every: 29 });
await page.getByRole("region", { name: "Your result" }).waitFor({ timeout: 40_000 });
await shot("results");

// 3. Drill: two warm up drills give it evidence, then it picks a weak spot.
for (let round = 0; round < 2; round++) {
  await page.getByRole("button", { name: "Drill", exact: true }).click();
  const drill = (await text().textContent()) ?? "";
  await typeLikeAPerson(drill, { every: 7 });
  await page.getByRole("region", { name: "Your result" }).waitFor();
}
await page.getByRole("button", { name: "Drill", exact: true }).click();
await page.getByRole("button", { name: "Finger guide" }).click();
await shot("drill");
await page.getByRole("button", { name: "Finger guide" }).click();

// 4. Code, mid run.
await page.getByRole("button", { name: "Code", exact: true }).click();
const code = (await text().textContent()) ?? "";
await typeLikeAPerson(code, { every: 17, limit: 44 });
await shot("code");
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
await page.locator("#habits").scrollIntoViewIfNeeded();
await shot("history-model");

// 6. Settings: every choice beside a preview of what it changes.
await page.getByRole("button", { name: "Settings" }).click();
await page.getByRole("heading", { name: "Settings", level: 1 }).waitFor();
await shot("settings");

// 7. Learn: the course map.
await page.getByRole("button", { name: "Learn", exact: true }).click();
await shot("learn");

await browser.close();
