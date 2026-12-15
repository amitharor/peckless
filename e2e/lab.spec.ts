import { execFileSync } from "node:child_process";
import { expect, type Page, test } from "@playwright/test";
import { freshEmail, signUp } from "./helpers.js";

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
  });

  test("tells the whole story without a key typed, and saves nothing", async ({ page }) => {
    const writes = watchWrites(page);
    await page.goto("/lab");
    // The made up typist types on their own.
    const replay = page.getByRole("region", { name: /wpm, touch types, with habits we planted/ });
    await expect(replay).toBeVisible();
    await expect(replay).toContainText(/\d+ slips?/);

    await expect(page.getByRole("heading", { name: "Every key is timed" })).toBeVisible();
    await expect(page.getByRole("img", { name: /Speed of each letter key/ })).toBeVisible();

    await expect(
      page.getByRole("heading", { name: "It finds the habits behind them" }),
    ).toBeVisible();
    await expect(
      page.getByText(/We planted \d+ habits in this typist, and it found \d+/),
    ).toBeVisible();
    await expect(page.getByText(/^planted \d/).first()).toBeVisible();

    const words = page.getByRole("list", { name: "Words picked for this typist" });
    await expect(words.getByRole("listitem").first()).toBeVisible();
    expect(writes).toEqual([]);
  });

  test("another typist changes the story, and the drill is real practice", async ({ page }) => {
    await page.goto("/lab");
    const replay = page.getByRole("region", { name: /with habits we planted/ });
    const before = await replay.getByText(/wpm/).first().textContent();
    await page.getByRole("button", { name: "Try another typist" }).click();
    await expect(replay.getByText(/wpm/).first()).not.toHaveText(before ?? "");

    await page.goto("/lab");
    const first = await page
      .getByRole("list", { name: "Words picked for this typist" })
      .getByRole("listitem")
      .first()
      .textContent();
    await page.getByRole("button", { name: "Type this drill yourself" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("button", { name: "Drill", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.locator("[data-practice-text]")).toContainText(first ?? "");
  });

  test("a new typist is shown how far their own model has to go", async ({ page }) => {
    await page.goto("/lab");
    await expect(page.getByText(/Your model has learned from 0 of the 1,500 keys/)).toBeVisible();
    await page.getByRole("button", { name: "Start a Flow run" }).click();
    await expect(page.getByRole("button", { name: "Flow", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("with a trained model, the last step shows your own habits", async ({ page }) => {
    test.setTimeout(120_000);
    const email = freshEmail();
    await signUp(page, email);
    // Four simulated months of practice, through the app's own code.
    execFileSync("pnpm", ["exec", "tsx", "scripts/seed_typist.ts", email], {
      env: process.env,
      stdio: "ignore",
    });
    await page.goto("/lab");
    await expect(page.getByText(/learning from your own runs/)).toBeVisible();
    await page.getByRole("button", { name: "Drill your words" }).click();
    await expect(page.getByRole("button", { name: "Drill", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});
