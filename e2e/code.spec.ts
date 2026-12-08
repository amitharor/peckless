import { expect, test } from "@playwright/test";
import { cls, flowText, freshEmail, signUp, targetOf } from "./helpers.js";

test.describe("Code", () => {
  test("types real code with symbols, and the language can be changed", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Code", exact: true }).click();
    await expect(page.getByRole("radio", { name: "TypeScript" })).toBeChecked();
    const typescript = await targetOf(page);
    expect(typescript).toMatch(/[(){}=;]/);

    // Shifted symbols score like any key.
    const opening = typescript.slice(0, 12);
    await page.keyboard.type(opening);
    await expect(flowText(page).locator(cls("correct"))).toHaveCount(opening.length);

    // Choices fade away while typing; Escape brings them back.
    await page.keyboard.press("Escape");
    await page.getByRole("radio", { name: "Rust" }).click();
    await expect(page.getByRole("radio", { name: "Rust" })).toBeChecked();
    expect(await targetOf(page)).not.toBe(typescript);
    await page.reload();
    await page.getByRole("button", { name: "Code", exact: true }).click();
    await expect(page.getByRole("radio", { name: "Rust" })).toBeChecked();
  });

  test("a finished code run is saved as its own mode", async ({ page }) => {
    await signUp(page, freshEmail());
    await page.getByRole("button", { name: "Code", exact: true }).click();
    await page.keyboard.type((await targetOf(page)).slice(0, 30), { delay: 20 });
    await expect(page.getByRole("region", { name: "Your result" })).toBeVisible({
      timeout: 35_000,
    });
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const body = (await (await fetch("/api/runs")).json()) as { runs: { mode: string }[] };
          return body.runs.map((run) => run.mode);
        }),
      )
      .toEqual(["code"]);
  });
});
