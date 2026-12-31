import { expect, type Page, test } from "@playwright/test";
import { cls, flowText, openApp, targetOf } from "./helpers.js";

async function noOverflow(page: Page) {
  const dimensions = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.width + 1);
}

test.describe("touch layouts", () => {
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 393, height: 852 },
    { width: 440, height: 956 },
    { width: 852, height: 393 },
    // Synthetic wide/foldable layout stress, not a named hardware profile.
    { width: 626, height: 890 },
    { width: 890, height: 951 },
  ]) {
    test(`routes fit ${viewport.width} × ${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await openApp(page);
      await expect(page.getByRole("button", { name: "Touch preview", exact: true })).toBeVisible();
      for (const name of ["Flow", "Code", "Drill", "Learn"]) {
        await page.getByRole("button", { name, exact: true }).click();
        await noOverflow(page);
      }
      await expect(page.getByRole("region", { name: "Learn preview" })).toBeVisible();
      for (const path of [
        "/stats",
        "/history",
        "/settings",
        "/account",
        "/film",
        "/lab",
        "/connect",
      ]) {
        await page.goto(path);
        await expect(page.locator("h1").first()).toBeAttached();
        await noOverflow(page);
      }
    });
  }

  test("touch preview is explicitly unranked and never enters history", async ({ page }) => {
    await openApp(page);
    await expect(page.getByRole("button", { name: "Touch preview", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.locator("[data-typing-input]")).not.toBeFocused();
    await page.getByRole("radio", { name: "15s" }).click();
    await page.getByRole("button", { name: "Start typing", exact: true }).click();
    await expect(page.locator("[data-typing-input]")).toBeFocused();
    await page.keyboard.type((await targetOf(page)).slice(0, 40), { delay: 30 });
    await expect(page.getByRole("region", { name: "Your result" })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByText("Touch preview · not saved or used for learning.")).toBeVisible();
    await expect(page.locator(cls("bigNumber"))).toHaveText("32");
    await page.getByRole("button", { name: "Stats", exact: true }).click();
    await expect(page.getByText("Nothing here yet.")).toBeVisible();
  });

  test("physical input preserves scoring and active text across resize", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Physical keyboard", exact: true }).click();
    await page.getByRole("radio", { name: "15s" }).click();
    await page.getByRole("button", { name: "Start typing", exact: true }).click();
    const target = await targetOf(page);
    await expect(page.locator("[data-typing-input]")).toHaveAttribute("inputmode", "none");
    await page.keyboard.type(target.slice(0, 5));
    const count = await flowText(page).locator(cls("correct")).count();
    expect(count).toBeGreaterThan(0);
    await page.setViewportSize({ width: 852, height: 393 });
    await expect(flowText(page).locator(cls("correct"))).toHaveCount(count);
    expect(await targetOf(page)).toBe(target);
    await page.keyboard.type(target.slice(5, 40), { delay: 30 });
    await expect(page.getByRole("region", { name: "Your result" })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator(cls("bigNumber"))).toHaveText("32");
    await page.setViewportSize({ width: 393, height: 852 });
    await page.getByRole("button", { name: "Stats", exact: true }).click();
    await expect(page.getByRole("list", { name: "Run history" })).toContainText("32");
  });

  test("touch restart requires confirmation", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Start typing", exact: true }).click();
    await page.keyboard.type((await targetOf(page)).slice(0, 5));
    const count = await flowText(page).locator(cls("correct")).count();
    expect(count).toBeGreaterThan(0);
    page.once("dialog", (dialog) => dialog.dismiss());
    await page.getByRole("button", { name: "Restart run" }).click();
    await expect(flowText(page).locator(cls("correct"))).toHaveCount(count);
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Restart run" }).click();
    await expect(flowText(page).locator(cls("correct"))).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Start typing", exact: true })).toBeVisible();
  });

  test("settings has mobile section navigation", async ({ page }) => {
    await page.goto("/settings");
    const picker = page.getByLabel("Jump to section");
    await expect(picker).toBeVisible();
    const options = await picker
      .locator("option")
      .evaluateAll((items) => items.map((item) => (item as HTMLOptionElement).value));
    expect(options.length).toBeGreaterThan(1);
    await picker.selectOption(options.at(-1) ?? "");
    await expect(page.locator(`[id="${options.at(-1)}"]`)).toBeInViewport();
  });
});
