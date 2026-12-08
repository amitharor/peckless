import { expect, test } from "@playwright/test";
import { finishFindF, freshEmail, serverLearn, signIn, signUp } from "./helpers.js";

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

  test("progress earned on two devices while offline adds up", async ({ browser }) => {
    const email = freshEmail();
    const first = await browser.newContext();
    const second = await browser.newContext();
    const a = await first.newPage();
    const b = await second.newPage();
    await signUp(a, email);
    await signIn(b, email);

    await first.setOffline(true);
    await second.setOffline(true);
    await finishFindF(a);
    await finishFindF(b);

    // Browsers under automation do not always announce the network is back.
    const reconnect = (page: typeof a) =>
      page.evaluate(() => window.dispatchEvent(new Event("online")));
    await first.setOffline(false);
    await reconnect(a);
    await expect.poll(async () => (await serverLearn(a))?.data.xp).toBe(700);
    await second.setOffline(false);
    await reconnect(b);
    await expect.poll(async () => (await serverLearn(b))?.data.xp).toBe(1400);

    // The first device catches up the next time it looks.
    await reconnect(a);
    await a.reload();
    await a.getByRole("button", { name: "Learn", exact: true }).click();
    await expect(a.getByText("2,600 XP to Hatchling")).toBeVisible();
    await first.close();
    await second.close();
  });

  test("an old build can not overwrite migrated progress", async ({ page }) => {
    await signUp(page, freshEmail());
    await finishFindF(page);
    await expect.poll(async () => (await serverLearn(page))?.data.xp).toBe(700);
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
    expect((await serverLearn(page))?.data.xp).toBe(700);
  });

  test("deleting an account removes its data and signs out", async ({ page }) => {
    await signUp(page, freshEmail());
    await finishFindF(page);
    await expect.poll(async () => (await serverLearn(page))?.data.xp).toBe(700);

    const result = await page.evaluate(async () => {
      const runs = await fetch("/api/runs");
      const removed = await fetch("/api/account", { method: "DELETE" });
      const after = await fetch("/api/data");
      return { runs: runs.status, removed: removed.status, after: after.status };
    });
    expect(result).toEqual({ runs: 200, removed: 200, after: 401 });
  });
});
