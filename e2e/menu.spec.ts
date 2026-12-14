import { expect, test } from "@playwright/test";
import { openApp } from "./helpers.js";

test.describe("menus", () => {
  test("a panel closes on a click outside it and on Escape", async ({ page }) => {
    await openApp(page);
    const open = () =>
      page
        .getByRole("button", { name: /sign in/i })
        .first()
        .click();
    await open();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(dialog).toBeHidden();

    await open();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("Stats is a report that says what it still needs", async ({ page }) => {
    await page.goto("/stats");
    await expect(page.getByRole("heading", { name: "Stats", level: 1 })).toBeVisible();
    // Each section says how much more data it needs rather than guessing.
    await expect(page.getByText(/Five 30 s Flow runs give a usual speed/)).toBeVisible();
    await expect(page.getByText(/Your typing model has learned from 0 of the/)).toBeVisible();
    // The old address still works.
    await page.goto("/history");
    await expect(page.getByRole("heading", { name: "Stats", level: 1 })).toBeVisible();
    await page.getByRole("button", { name: "Flow", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("Settings is a page with its own address, and Back leaves it", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    await expect(page.locator("[data-practice-text]").first()).toBeHidden();
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator("[data-practice-text]").first()).toBeVisible();
    // A link straight to it works too.
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  });

  test("the guide can wait for a miss before it shows", async ({ page }) => {
    await page.goto("/settings");
    await page.getByRole("radio", { name: "After a miss" }).click();
    await page.getByRole("button", { name: "Flow", exact: true }).click();
    const dock = page.locator("[data-dock]");
    await expect(dock).toHaveAttribute("data-open", "false");
    const first =
      ((await page.locator("[data-practice-text]").first().textContent()) ?? "")[0] ?? "a";
    await page.keyboard.type(first === "x" ? "z" : "x");
    await expect(dock).toHaveAttribute("data-open", "true");
    const second =
      ((await page.locator("[data-practice-text]").first().textContent()) ?? "")[1] ?? "a";
    await page.keyboard.type(second);
    await expect(dock).toHaveAttribute("data-open", "false");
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
