import { expect, test } from "@playwright/test";
import { finishLesson, freshEmail, serverLearn, signIn, signUp } from "./helpers.js";

test.describe("accounts and sync", () => {
  test("a guest is told progress is not saved", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Sign in to save" })).toBeVisible();
  });

  test("the shared prior stays empty until enough typists opt in", async ({ page, request }) => {
    const response = await request.get("/api/prior");
    expect(response.ok()).toBe(true);
    expect(await response.json()).toEqual({ prior: null });
    // Sharing is off unless chosen.
    await signUp(page, freshEmail());
    await page.goto("/account");
    const share = page.getByRole("switch", { name: "Help new typists start faster" });
    await expect(share).toHaveAttribute("aria-checked", "false");
    await share.click();
    await expect(share).toHaveAttribute("aria-checked", "true");
  });

  test("a write for an earlier account is refused before it reaches storage", async ({ page }) => {
    await signUp(page, freshEmail());
    const result = await page.evaluate(async () => {
      const before = await (await fetch("/api/data")).json();
      const response = await fetch("/api/data/settings", {
        method: "PUT",
        headers: { "content-type": "application/json", "x-peckless-account": "previous-account" },
        body: JSON.stringify({ data: { stale: true }, baseVersion: 0 }),
      });
      const after = await (await fetch("/api/data")).json();
      return { status: response.status, before: before.settings, after: after.settings };
    });
    expect(result.status).toBe(412);
    expect(result.after).toEqual(result.before);
  });

  test("progress earned on two devices while offline adds up", async ({ browser }) => {
    const email = freshEmail();
    const first = await browser.newContext();
    const second = await browser.newContext();
    const a = await first.newPage();
    const b = await second.newPage();
    await signUp(a, email);
    await signIn(b, email);
    // Let each page finish loading, Learn's word list included, before the network goes.
    await a.waitForLoadState("networkidle");
    await b.waitForLoadState("networkidle");

    await first.setOffline(true);
    await second.setOffline(true);
    await finishLesson(a);
    await finishLesson(b);

    // Browsers under automation do not always announce the network is back.
    const reconnect = (page: typeof a) =>
      page.evaluate(() => window.dispatchEvent(new Event("online")));
    await first.setOffline(false);
    await reconnect(a);
    await expect
      .poll(async () => (await serverLearn(a))?.data.totals?.keys ?? 0)
      .toBeGreaterThan(50);
    const afterA = (await serverLearn(a))?.data.totals?.keys ?? 0;
    await second.setOffline(false);
    await reconnect(b);
    // Lesson totals from both devices add up; neither overwrites the other.
    await expect
      .poll(async () => (await serverLearn(b))?.data.totals?.keys ?? 0)
      .toBeGreaterThan(afterA + 50);
    await first.close();
    await second.close();
  });

  test("a run that fails to send is sent again without waiting for the next visit", async ({
    page,
  }) => {
    await signUp(page, freshEmail());
    // The first upload fails as if the network dropped; the ones after go through.
    let refused = 0;
    await page.route("**/api/runs", async (route) => {
      if (route.request().method() === "POST" && refused === 0) {
        refused++;
        await route.fulfill({ status: 503, body: "" });
      } else await route.continue();
    });
    const saved = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/runs") &&
        response.request().method() === "POST" &&
        response.ok(),
      { timeout: 15_000 },
    );
    await finishLesson(page);
    await saved;
    expect(refused).toBe(1);
    const runs = await page.evaluate(
      async () => (await (await fetch("/api/runs")).json()) as unknown,
    );
    expect(JSON.stringify(runs)).toContain("learn");
  });

  test("an old build can not overwrite migrated progress", async ({ page }) => {
    await signUp(page, freshEmail());
    await finishLesson(page);
    await expect.poll(async () => (await serverLearn(page))?.data.touch?.lessons).toBe(1);
    const version = (await serverLearn(page))?.version ?? 0;

    const status = await page.evaluate(async (baseVersion) => {
      const response = await fetch("/api/data/learn", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ data: { xp: 5 }, baseVersion }),
      });
      return response.status;
    }, version);
    expect(status).toBe(426);
    expect((await serverLearn(page))?.data.touch?.lessons).toBe(1);
  });

  test("deleting an account removes its data and signs out", async ({ page }) => {
    await signUp(page, freshEmail());
    await finishLesson(page);
    await expect.poll(async () => (await serverLearn(page))?.data.touch?.lessons).toBe(1);

    const result = await page.evaluate(async () => {
      const runs = await fetch("/api/runs");
      const removed = await fetch("/api/account", { method: "DELETE" });
      const after = await fetch("/api/data");
      return { runs: runs.status, removed: removed.status, after: after.status };
    });
    expect(result).toEqual({ runs: 200, removed: 200, after: 401 });
  });
});
