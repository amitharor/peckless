import { execFileSync } from "node:child_process";
import { expect, type Page, test } from "@playwright/test";
import { freshEmail, signUp } from "./helpers.js";

const labText = (page: Page) => page.locator("[data-lab-text]");

/** Every request that could change data: anything but a read. */
function watchWrites(page: Page) {
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") writes.push(`${request.method()} ${request.url()}`);
  });
  return writes;
}

test.describe("Lab", () => {
  test("is a page of its own, linked from the header", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Lab", exact: true }).click();
    await expect(page).toHaveURL(/\/lab$/);
    await expect(page.getByRole("heading", { name: "Lab", level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Lab", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await page.reload();
    await expect(page.getByRole("heading", { name: "Lab", level: 1 })).toBeVisible();
    await page.getByRole("button", { name: "Flow", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("a round trains the Lab's model and saves nothing at all", async ({ page }) => {
    await signUp(page, freshEmail());
    await page.goto("/lab");
    // A new typist has no model of their own to copy yet.
    await expect(
      page
        .getByRole("radiogroup", { name: "Start the model from" })
        .getByRole("radio", { name: "Yours" }),
    ).toBeDisabled();
    await expect(labText(page).locator("span").first()).toBeVisible();
    const stored = () => page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
    const before = await stored();
    const writes = watchWrites(page);

    await page.locator("[data-lab-stage]").click();
    const text = (await labText(page).textContent()) ?? "";
    await page.keyboard.type(text, { delay: 15 });

    const strip = page.locator("dl").filter({ hasText: "this round" });
    await expect(strip).toBeVisible();
    await expect(strip).toContainText("keys learned");
    await expect(strip).toContainText("100% first try");
    // Nowhere near enough keys yet, so the model stays quiet and says so.
    await expect(page.getByText(/keys learned\. It stays quiet/)).toBeVisible();
    await expect(page.getByText(/of the way to saying anything/)).toBeVisible();

    expect(await stored()).toBe(before);
    expect(writes).toEqual([]);
    // A new round is ready straight away.
    await expect(labText(page).locator("span").first()).toBeVisible();
  });

  test("inside a word waits for a model that has learned enough", async ({ page }) => {
    await page.goto("/lab");
    const word = page.getByRole("textbox", { name: "A word" });
    await word.fill("Hello, 42");
    await expect(page.getByText(/has learned from 0 of the 1,500 keys/)).toBeVisible();
    await word.fill("");
    await expect(page.getByText("Letters only, up to 16.")).toBeVisible();
  });

  test.describe("simulations", () => {
    test.use({ reducedMotion: "reduce" });

    test("planted habits shows what the model found against the truth", async ({ page }) => {
      await page.goto("/lab");
      await page.getByRole("button", { name: "Watch it learn" }).click();
      await expect(page.getByText(/habits planted in this typist/)).toBeVisible();
      await expect(page.getByText("20 of 20")).toBeVisible();
      await expect(page.getByText(/^planted \d/).first()).toBeVisible();
      // Another typist starts over.
      await page.getByRole("button", { name: "Another typist" }).first().click();
      await expect(page.getByText("0 of 20")).toBeVisible();
      await expect(page.getByRole("button", { name: "Watch it learn" })).toBeVisible();
    });

    test("picking drills compares the bandit with random picks", async ({ page }) => {
      await page.goto("/lab");
      await page.getByRole("button", { name: "Play 150 drills" }).click();
      await expect(page.getByText(/of the last 50/)).toBeVisible();
      await expect(page.getByText("150 of 150")).toBeVisible();
      await expect(page.getByText(/Hidden effects:/)).toBeVisible();
      await expect(
        page.getByRole("list", { name: "How often each kind of drill was picked" }),
      ).toBeVisible();
    });
  });
});

test.describe("Lab with a trained model of your own", () => {
  test("a copy of yours shows what one round moves, and looks inside words", async ({ page }) => {
    test.setTimeout(120_000);
    const email = freshEmail();
    await signUp(page, email);
    // Four simulated months of practice, through the app's own code.
    execFileSync("pnpm", ["exec", "tsx", "scripts/seed_typist.ts", email], {
      env: process.env,
      stdio: "ignore",
    });
    await page.goto("/lab");
    const start = page.getByRole("radiogroup", { name: "Start the model from" });
    await start.getByRole("radio", { name: "Yours" }).click();
    await expect(start.getByRole("radio", { name: "Yours" })).toHaveAttribute(
      "aria-checked",
      "true",
    );

    await page.locator("[data-lab-stage]").click();
    await page.keyboard.type((await labText(page).textContent()) ?? "", { delay: 15 });
    await expect(page.getByText(/where it stood before this round/)).toBeVisible();
    await expect(page.getByText(/^was \d/).first()).toBeVisible();

    // The same trained model, looked at one key at a time.
    await expect(
      page.getByRole("list", { name: "Chance of a slip on each key of between" }),
    ).toBeVisible();
    await expect(page.getByText(/The riskiest key in between is/)).toBeVisible();

    // Its words become a real drill.
    await page.getByRole("button", { name: "Drill the words it picked" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("button", { name: "Drill", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});
