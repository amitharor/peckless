import { expect, test } from "@playwright/test";
import { finishFindF, learnText } from "./helpers.js";

test.describe("Learn", () => {
  test("a finished screen pays stars and experience, and the lesson goes on", async ({ page }) => {
    await page.goto("/");
    await finishFindF(page);
    await page.keyboard.press("Enter");
    const text = (await learnText(page).textContent()) ?? "";
    expect(text.replaceAll(" ", "")).toMatch(/^f+$/);
    await page.keyboard.type(text, { delay: 30 });
    // A clean screen: three stars, 700 points, on top of the 700 for finding F.
    await expect(page.getByText("+700 XP")).toBeVisible();
    await expect(page.getByText("2,600 XP to Hatchling")).toBeVisible();
  });

  test("a wrong key does not move a lesson forward", async ({ page }) => {
    await page.goto("/");
    await finishFindF(page);
    await page.keyboard.press("Enter");
    const text = (await learnText(page).textContent()) ?? "";
    await page.keyboard.type("jjj");
    await page.keyboard.type(text, { delay: 30 });
    // Three misses on 19 keys is under the three star mark, but it still finishes.
    await expect(page.getByText(/\+\d+ XP/)).toBeVisible();
  });
});
