import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { cls, flowText, openApp, targetOf } from "./helpers.js";

test.describe("typing", () => {
  test("marks right keys, wrong keys and a corrected key", async ({ page }) => {
    await openApp(page);
    const target = await targetOf(page);
    const first = target.split(" ")[0] ?? "";
    const wrong = first[0] === "x" ? "z" : "x";

    await page.keyboard.type(wrong);
    await expect(flowText(page).locator(cls("incorrect"))).toHaveCount(1);

    await page.keyboard.press("Backspace");
    await expect(flowText(page).locator(cls("incorrect"))).toHaveCount(0);

    await page.keyboard.type(first);
    await expect(flowText(page).locator(cls("correct"))).toHaveCount(first.length - 1);
    // The retyped first letter is right now, and remembered as corrected.
    await expect(flowText(page).locator(cls("fixed"))).toHaveCount(1);
  });

  test("keeps extra letters in their word and lets space skip ahead", async ({ page }) => {
    await openApp(page);
    const [first = "", second = ""] = (await targetOf(page)).split(" ");

    await page.keyboard.type(`${first}qq`);
    await expect(flowText(page).locator(cls("extra"))).toHaveCount(2);

    // Space moves to the next word; one letter of it, then space again skips the rest.
    await page.keyboard.type(` ${second[0]} `);
    await expect(flowText(page).locator(cls("missed"))).toHaveCount(second.length - 1);
  });

  test("a 15 second run ends at 15 seconds and the choice is kept", async ({ page }) => {
    await openApp(page);
    await page.getByRole("radio", { name: "15s" }).click();
    await expect(page.getByRole("radio", { name: "15s" })).toHaveAttribute("aria-checked", "true");
    const target = await targetOf(page);
    await page.keyboard.type(target.slice(0, 40), { delay: 30 });
    await expect(page.getByRole("region", { name: "Your result" })).toBeVisible({
      timeout: 20_000,
    });
    // 40 correct characters in 15 seconds is 32 words per minute.
    await expect(page.locator(cls("bigNumber"))).toHaveText("32");
    // Stats opens on the length you use, with the run in its table. A guest's
    // runs live for the visit, so Stats is opened from the menu.
    await page.getByRole("button", { name: "Stats" }).click();
    await expect(page.getByRole("button", { name: /15 s\s*32/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const table = page.getByRole("table").last();
    await expect(table.getByRole("row")).toHaveCount(2);
    await expect(table).toContainText("15 s");
    await page.getByRole("radio", { name: "day" }).click();
    await expect(table.getByRole("row")).toHaveCount(2);
    await page.getByRole("button", { name: "Show this run second by second" }).click();
    await expect(page.getByRole("img", { name: /Speed through 15 seconds/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Export CSV" })).toBeEnabled();

    await page.goto("/");
    await expect(page.getByRole("radio", { name: "15s" })).toHaveAttribute("aria-checked", "true");
  });

  test("finishes a 30 second test with a result that counts", async ({ page }) => {
    await openApp(page);
    const target = await targetOf(page);
    await page.keyboard.type(target.slice(0, 40), { delay: 30 });
    await expect(page.getByRole("region", { name: "Your result" })).toBeVisible({
      timeout: 35_000,
    });
    // 40 correct characters in 30 seconds is 16 words per minute.
    await expect(page.locator(cls("bigNumber"))).toHaveText("16");
    await expect(page.getByText("not counted toward your best")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Go again/ })).toBeVisible();
    // The run as a line, its numbers as one strip.
    await expect(page.getByRole("img", { name: /Speed through 30 seconds/ })).toBeVisible();
    await expect(page.locator(cls("strip")).locator("dd")).toHaveCount(5);
    // Every number of the run is in the strip, characters as right/wrong/extra/skipped.
    await expect(page.locator(cls("chars"))).toHaveText("40/0/0/0");
    // The words typed, every letter right first time.
    await page.getByRole("button", { name: /Show the \d+ words you typed/ }).click();
    const typed = page.getByRole("region", { name: "Words typed" });
    await expect(typed).toContainText(target.split(" ")[0] ?? "");
    await expect(typed.locator(cls("incorrect"))).toHaveCount(0);
  });

  test("Escape starts over with new text", async ({ page }) => {
    await openApp(page);
    const before = await targetOf(page);
    await page.keyboard.type(before.slice(0, 5));
    await page.keyboard.press("Escape");
    await expect(flowText(page).locator(cls("correct"))).toHaveCount(0);
    expect(await targetOf(page)).not.toBe(before);
  });

  test("text that was not typed is left out and the run does not count", async ({ page }) => {
    await openApp(page);
    const target = await targetOf(page);
    await page.keyboard.type(target.slice(0, 3));
    await page.getByLabel("Typing input").evaluate((input: HTMLTextAreaElement) => {
      input.value = "zzz";
      input.dispatchEvent(new InputEvent("input", { inputType: "insertText", data: "zzz" }));
    });
    await expect(page.getByLabel("Typing input")).toHaveValue("");
    await expect(flowText(page).locator(cls("correct"))).toHaveCount(3);
    await expect(page.getByText("not counted toward your best")).toBeVisible({ timeout: 35_000 });
  });

  test("the typing field gives password managers nothing to offer on", async ({ page }) => {
    await openApp(page);
    // Single line text inputs attract saved sign in popups; a textarea does not.
    const field = page.getByLabel("Typing input");
    await expect(field).toHaveJSProperty("tagName", "TEXTAREA");
    await expect(field).toHaveAttribute("autocomplete", "off");
    await expect(page.locator('input[type="text"], input:not([type])')).toHaveCount(0);
  });

  test("says when Caps Lock is on", async ({ page }) => {
    await openApp(page);
    const press = (type: string, on: boolean) =>
      page.getByLabel("Typing input").evaluate(
        (input, [name, caps]) =>
          input.dispatchEvent(
            new KeyboardEvent(name as string, {
              key: "CapsLock",
              modifierCapsLock: caps as boolean,
            }),
          ),
        [type, on] as const,
      );
    await press("keydown", true);
    await expect(page.getByText("Caps Lock is on")).toBeVisible();
    await press("keyup", false);
    await expect(page.getByText("Caps Lock is on")).toBeHidden();
  });

  test("a run that beats a record says so", async ({ page }) => {
    await openApp(page);
    await page.getByRole("radio", { name: "15s" }).click();
    let target = await targetOf(page);
    await page.keyboard.type(target.slice(0, 20), { delay: 30 });
    await expect(page.getByRole("region", { name: "Your result" })).toBeVisible({
      timeout: 20_000,
    });
    // The first run sets records without a fanfare.
    await expect(page.getByRole("complementary", { name: "New records" })).toHaveCount(0);
    await page.getByRole("button", { name: "Flow", exact: true }).click();
    target = await targetOf(page);
    await page.keyboard.type(target.slice(0, 40), { delay: 30 });
    await expect(page.getByRole("region", { name: "Your result" })).toBeVisible({
      timeout: 20_000,
    });
    const news = page.getByRole("complementary", { name: "New records" });
    await expect(news).toContainText("Fastest 15 s run");
    await expect(news).toContainText("up from 16 wpm");
  });

  test("the week saves as an image", async ({ page }) => {
    await openApp(page);
    await page.getByRole("radio", { name: "15s" }).click();
    const target = await targetOf(page);
    await page.keyboard.type(target.slice(0, 30), { delay: 30 });
    await expect(page.getByRole("region", { name: "Your result" })).toBeVisible({
      timeout: 20_000,
    });
    await page.getByRole("button", { name: "Stats" }).click();
    await expect(page.getByText(/Your week/)).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Save as image" }).click(),
    ]);
    // WebKit names blob downloads itself, so check the file is a PNG instead.
    const file = await download.path();
    const bytes = file ? await readFile(file) : Buffer.alloc(0);
    expect(bytes.subarray(1, 4).toString()).toBe("PNG");
  });
});
