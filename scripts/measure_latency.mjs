/**
 * Measures what one keystroke costs in a real browser and, optionally,
 * records the run as a replayable trace.
 *
 *   node scripts/measure_latency.mjs [url] [--trace file.json]
 *
 * Two numbers per key, at each CPU throttling rate:
 *
 * - handler: time inside the app's `beforeinput` work. A capturing listener
 *   on the window stamps the start and a bubbling one the end, so the app
 *   needs no instrumentation of its own.
 * - paint: from the key event's own timestamp to the first task after the
 *   next animation frame, by which point that frame's style, layout and
 *   paint have run on the main thread.
 *
 * The typist is scripted: uneven gaps, a corrected slip every 23rd letter
 * and an uncorrected one every 57th. Needs Chrome; set CHROME_PATH.
 */
import { writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const args = process.argv.slice(2);
const traceAt = args.indexOf("--trace");
const traceFile = traceAt >= 0 ? args[traceAt + 1] : null;
const base = args.find((arg) => arg.startsWith("http")) ?? "http://localhost:4173";
const RATES = [1, 4];
const TEST_MS = 30_000;

function instrument() {
  const samples = { handler: [], paint: [] };
  let started = 0;
  window.addEventListener(
    "beforeinput",
    (event) => {
      started = performance.now();
      const pressed = event.timeStamp;
      requestAnimationFrame(() => {
        const channel = new MessageChannel();
        channel.port1.onmessage = () => samples.paint.push(performance.now() - pressed);
        channel.port2.postMessage(null);
      });
    },
    { capture: true },
  );
  window.addEventListener("beforeinput", () => samples.handler.push(performance.now() - started));
  window.pecklessLatency = samples;
}

/** A small seeded generator, so every run types with the same rhythm. */
function random(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 2 ** 32;
    return state / 2 ** 32;
  };
}

const wrongFor = (char) => (char === "x" ? "z" : "x");

async function typeFlow(page) {
  const next = random(7);
  const text = await page.locator("[data-practice-text]").textContent();
  const started = Date.now();
  let letters = 0;
  for (const char of text) {
    if (Date.now() - started > TEST_MS + 500) break;
    if (char !== " ") {
      letters++;
      if (letters % 57 === 0) {
        await page.keyboard.type(wrongFor(char));
        await page.waitForTimeout(110 + next() * 100);
        continue;
      }
      if (letters % 23 === 0) {
        await page.keyboard.type(wrongFor(char));
        await page.waitForTimeout(120 + next() * 80);
        await page.keyboard.press("Backspace");
        await page.waitForTimeout(60 + next() * 40);
      }
    }
    await page.keyboard.type(char);
    await page.waitForTimeout(110 + next() * 100);
  }
  await page
    .waitForFunction(() => document.querySelector("[data-practice-text]") === null, null, {
      timeout: 10_000,
    })
    .catch(() => {});
}

function stats(values) {
  if (values.length < 50) throw new Error("Insufficient latency samples");
  const sorted = [...values].sort((a, b) => a - b);
  const at = (share) => sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))];
  const round = (value) => Math.round(value * 100) / 100;
  return {
    keys: sorted.length,
    median: round(at(0.5)),
    p95: round(at(0.95)),
    p99: round(at(0.99)),
    max: round(at(1)),
  };
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? chromium.executablePath(),
  args: ["--no-sandbox"],
});
const results = [];
for (const rate of RATES) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.addInitScript(instrument);
  await page.goto(`${base}/?trace`);
  await page.locator("[data-practice-text] span").first().waitFor();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate });
  await typeFlow(page);
  const samples = await page.evaluate(() => window.pecklessLatency);
  results.push({ rate, handler: stats(samples.handler), paint: stats(samples.paint) });
  if (rate === 1 && traceFile) {
    const trace = await page.evaluate(() => window.pecklessTrace ?? null);
    if (!trace) throw new Error("the run did not finish, so there is no trace to save");
    await writeFile(traceFile, `${JSON.stringify(trace)}\n`);
  }
  await context.close();
}
const version = browser.version();
await browser.close();

console.log(`Chrome ${version}, Flow, ${TEST_MS / 1000} s`);
console.log(
  "| CPU | Keys | Handler median | Handler p95 | Handler p99 | Handler max | Paint median | Paint p95 | Paint p99 | Paint max |",
);
console.log("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
for (const { rate, handler, paint } of results) {
  console.log(
    `| ${rate}x | ${handler.keys} | ${handler.median} ms | ${handler.p95} ms | ${handler.p99} ms | ${handler.max} ms | ${paint.median} ms | ${paint.p95} ms | ${paint.p99} ms | ${paint.max} ms |`,
  );
}

if (args.includes("--check")) {
  for (const { rate, handler, paint } of results) {
    if (handler.p95 > 4 || paint.p95 > 50 || paint.keys < handler.keys * 0.95) {
      throw new Error(`Flow latency budget exceeded at ${rate}x`);
    }
  }
}
