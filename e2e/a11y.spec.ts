import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { flowText, freshEmail, signUp, targetOf } from "./helpers.js";

// Every screen, in both themes, against WCAG 2.1 AA. Reduced motion puts
// every chart in its final state, so contrast is checked on what stays.
for (const scheme of ["light", "dark"] as const) {
  test.describe(`accessibility, ${scheme}`, () => {
    test.use({ colorScheme: scheme, reducedMotion: "reduce" });

    const scan = async (page: Page, where: string) => {
      const result = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      const found = result.violations.map(
        (violation) =>
          `${where}: ${violation.id} (${violation.impact}) ${violation.nodes
            .slice(0, 3)
            .map((node) => node.target.join(" "))
            .join(" | ")}`,
      );
      expect(found).toEqual([]);
      // Nothing may make the page scroll sideways, the sun included.
      const sideways = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(sideways, `${where} scrolls sideways`).toBe(0);
    };

    test("every screen passes", async ({ page }) => {
      test.setTimeout(120_000);
      await signUp(page, freshEmail());
      await expect(flowText(page).locator("span").first()).toBeVisible();
      await scan(page, "practice");

      await page.getByRole("radio", { name: "15s" }).click();
      const target = await targetOf(page);
      await page.keyboard.type(target.slice(0, 30), { delay: 30 });
      await expect(page.getByRole("region", { name: "Your result" })).toBeVisible({
        timeout: 20_000,
      });
      await scan(page, "result");

      await page.getByRole("button", { name: "Stats" }).click();
      await expect(page.getByRole("heading", { name: "Stats", level: 1 })).toBeVisible();
      await scan(page, "stats");

      await page.goto("/settings");
      await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
      await scan(page, "settings");

      await page.goto("/lab");
      await expect(page.getByRole("heading", { name: "Lab", level: 1 })).toBeVisible();
      await page.getByRole("button", { name: "Watch it learn" }).click();
      await page.getByRole("button", { name: "Play 150 drills" }).click();
      await expect(page.getByText(/of the last 50/)).toBeVisible();
      await scan(page, "lab");

      await page.goto("/account");
      await expect(page.getByRole("heading", { name: "Account", level: 1 })).toBeVisible();
      await scan(page, "account");

      await page.goto("/");
      await page.getByRole("button", { name: "Learn", exact: true }).click();
      await page.waitForTimeout(500);
      await scan(page, "learn");
    });
  });
}
