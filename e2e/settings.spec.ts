import { expect, test } from "@playwright/test";
import { cls, flowText, openApp, targetOf } from "./helpers.js";

test.describe("typing settings", () => {
  test("a search narrows Settings to the matching section", async ({ page }) => {
    await page.goto("/settings");
    await page.getByRole("searchbox").fill("backspace");
    await expect(page.getByRole("heading", { name: "Runs", level: 2 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Look", level: 2 })).toHaveCount(0);
    await expect(page.getByText("On a slip")).toHaveCount(0);
    await page.getByRole("searchbox").fill("zzz");
    await expect(page.getByText(/No setting matches/)).toBeVisible();
  });

  test("with Backspace set to never, a wrong key stays wrong", async ({ page }) => {
    await page.goto("/settings");
    await page
      .getByRole("radiogroup", { name: "Backspace" })
      .getByRole("radio", { name: "Never" })
      .click();
    await page.getByRole("button", { name: "Flow", exact: true }).click();
    const first = (await targetOf(page))[0] ?? "a";
    await page.keyboard.type(first === "x" ? "z" : "x");
    await page.keyboard.press("Backspace");
    await expect(flowText(page).locator(cls("incorrect"))).toHaveCount(1);
  });

  test("within the word, Backspace can't reach the word before", async ({ page }) => {
    await page.goto("/settings");
    await page
      .getByRole("radiogroup", { name: "Backspace" })
      .getByRole("radio", { name: "In the word" })
      .click();
    await page.getByRole("button", { name: "Flow", exact: true }).click();
    const [first = ""] = (await targetOf(page)).split(" ");
    const wrongLast = first.slice(0, -1) + (first.at(-1) === "x" ? "z" : "x");
    await page.keyboard.type(`${wrongLast} `);
    await page.keyboard.press("Backspace");
    await expect(flowText(page).locator(cls("incorrect"))).toHaveCount(1);
  });

  test("waiting on a slip keeps the caret until the right key", async ({ page }) => {
    await page.goto("/settings");
    await page
      .getByRole("radiogroup", { name: "On a slip" })
      .getByRole("radio", { name: "Wait" })
      .click();
    await page.getByRole("button", { name: "Flow", exact: true }).click();
    const target = await targetOf(page);
    const first = target[0] ?? "a";
    await page.keyboard.type(first === "x" ? "z" : "x");
    await expect(flowText(page).locator(cls("miss"))).toHaveCount(1);
    await expect(flowText(page).locator(cls("correct"))).toHaveCount(0);
    await page.keyboard.type(first);
    await expect(flowText(page).locator(cls("fixed"))).toHaveCount(1);
  });

  test("live speed shows while typing, and the choice outlasts a reload", async ({ page }) => {
    await page.goto("/settings");
    await page
      .getByRole("radiogroup", { name: "Live speed" })
      .getByRole("radio", { name: "On" })
      .click();
    await page.reload();
    await expect(
      page.getByRole("radiogroup", { name: "Live speed" }).getByRole("radio", { name: "On" }),
    ).toHaveAttribute("aria-checked", "true");
    await openApp(page);
    const target = await targetOf(page);
    await page.keyboard.type(target.slice(0, 25), { delay: 40 });
    await expect(page.locator(cls("liveValue")).first()).not.toHaveText("0");
  });
});

test.describe("pace caret", () => {
  test("Best replays your best run second by second", async ({ page }) => {
    // A guest's runs last for the visit, so everything happens in one visit.
    await page.goto("/settings");
    await page
      .getByRole("radiogroup", { name: "Pace caret" })
      .getByRole("radio", { name: "Best" })
      .click();
    await page.getByRole("button", { name: "Flow", exact: true }).click();
    await page.getByRole("radio", { name: "15s" }).click();
    // A burst: 40 characters in about a second, then nothing. Its average is
    // 32 wpm, but its ghost should be 40 characters in after two seconds.
    const first = await targetOf(page);
    await page.keyboard.type(first.slice(0, 40), { delay: 25 });
    await expect(page.getByRole("region", { name: "Your result" })).toBeVisible({
      timeout: 20_000,
    });
    await page.getByRole("button", { name: "Flow", exact: true }).click();
    const next = await targetOf(page);
    await page.keyboard.type(next.slice(0, 1));
    await page.waitForTimeout(2500);
    const ghostX = await page.locator(cls("pace")).evaluate((element) => {
      const match = /translate\(([-\d.]+)px/.exec((element as HTMLElement).style.transform);
      return match ? Number(match[1]) : 0;
    });
    // A steady 32 wpm caret would be about 7 characters in; the replay is far past that.
    const letters = flowText(page).locator("span");
    const twelfth = await letters
      .nth(12)
      .evaluate((element) => (element as HTMLElement).offsetLeft);
    expect(ghostX).toBeGreaterThan(twelfth);
  });
});
