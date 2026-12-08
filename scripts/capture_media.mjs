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

/**
 * Types like a person at about 70 WPM: uneven gaps, slower on far keys, and
 * a slip on every `every`th letter. Every other slip is fixed with Backspace;
 * the rest stand, as a wrong letter in place of the right one.
 */
async function typeLikeAPerson(target, { every = 0, limit = target.length } = {}) {
  let letters = 0;
  let slips = 0;
  for (const char of target.slice(0, limit)) {
    await page.waitForTimeout(110 + next() * 90 + (SLOW.has(char) ? 140 : 0));
    if (char !== " " && every && ++letters % every === 0) {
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

// 5. History, with the runs above.
await page.getByRole("button", { name: "History" }).click();
await page.getByRole("dialog").waitFor();
await shot("history");
await page.keyboard.press("Escape");

// 6. Settings: every choice beside a preview of what it changes.
await page.getByRole("button", { name: "Settings" }).click();
await page.getByRole("heading", { name: "Settings", level: 1 }).waitFor();
await shot("settings");

// 7. Learn: the course map.
await page.getByRole("button", { name: "Learn", exact: true }).click();
await shot("learn");

await browser.close();
