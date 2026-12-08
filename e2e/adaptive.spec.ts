import { expect, test } from "@playwright/test";
import { flowText, openApp, targetOf } from "./helpers.js";

test.describe("adaptive practice", () => {
  test("words missed in a run can be practiced on their own", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Drill", exact: true }).click();
    await expect(page.getByText("Warm up")).toBeVisible();
    const words = (await targetOf(page)).split(" ");
    // Miss the first letter of two different words, then fix it.
    const slips = [...new Set(words.filter((word) => word.length > 2))].slice(0, 2);
    for (const [index, word] of words.entries()) {
      if (slips.includes(word)) {
        await page.keyboard.type(word[0] === "q" ? "w" : "q");
        await page.keyboard.press("Backspace");
      }
      await page.keyboard.type(index < words.length - 1 ? `${word} ` : word);
    }
    await expect(page.getByText("2 words tripped you up")).toBeVisible();

    await page.getByRole("button", { name: "Practice them" }).click();
    await expect(page.getByText("Your missed words")).toBeVisible();
    const drill = new Set((await flowText(page).textContent())?.split(" "));
    expect([...drill].sort()).toEqual([...slips].sort());
  });

  test("the target speed can follow the typist or be fixed", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Settings" }).click();
    await expect(page.getByRole("radio", { name: "Follow me" })).toBeChecked();
    await expect(page.getByText("Aim for 40 wpm")).toBeVisible();
    await page.getByLabel("Target speed in words per minute").fill("100");
    await expect(page.getByRole("radio", { name: "Fixed" })).toBeChecked();
    await expect(page.getByText("Aim for 100 wpm")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Aim for 100 wpm")).toBeVisible();
  });
});
