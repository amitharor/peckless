import { expect, test } from "@playwright/test";
import { openApp } from "./helpers.js";

test.describe("menus", () => {
  test("a panel closes on a click outside it and on Escape", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "History" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(dialog).toBeHidden();

    await page.getByRole("button", { name: "Settings" }).click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("the chosen theme survives a reload", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByRole("radio", { name: "Dark" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });

  test("Drill explains what it picked", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Drill" }).click();
    await expect(page.getByText("Warm up")).toBeVisible();
  });
});
