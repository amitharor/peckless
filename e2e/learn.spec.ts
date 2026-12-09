import { expect, test } from "@playwright/test";
import { finishLesson } from "./helpers.js";

test.describe("Learn", () => {
  test("starts with the hands, then real words from the home row and e", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Learn", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Hands first." })).toBeVisible();
    await page.keyboard.press("f");
    await page.keyboard.press("j");
    const text = (await page.locator("[data-learn-text]").textContent()) ?? "";
    expect(text.replaceAll(" ", "")).toMatch(/^[asdfjkle]+$/);
    // The key strip shows all 26 letters, 8 of them in play.
    await expect(page.getByText("8 in play", { exact: false })).toBeVisible();
    await expect(page.getByText("0 of 26 keys learned", { exact: false })).toBeVisible();
  });

  test("a lesson moves the focus key along and the next lesson is ready", async ({ page }) => {
    await page.goto("/");
    const first = await finishLesson(page);
    await expect(page.getByText(/Last lesson: \d+ wpm, \d+% first try/)).toBeVisible();
    const next = (await page.locator("[data-learn-text]").textContent()) ?? "";
    expect(next).not.toBe(first);
    // The hands screen is only shown once.
    await page.reload();
    await page.getByRole("button", { name: "Learn", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Hands first." })).toHaveCount(0);
    await expect(page.locator("[data-learn-text]")).toBeVisible();
  });
});
