import { expect, type Page, test } from "@playwright/test";

/** Every request that could change data: anything but a read. */
function watchWrites(page: Page) {
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") writes.push(`${request.method()} ${request.url()}`);
  });
  return writes;
}

const video = (page: Page) => page.locator("video");

/**
 * Opens the film and waits until it plays. A browser build without H.264
 * (Playwright's WebKit and Firefox on Linux) can't play it; the page then
 * opens on its last card, which the last test covers, and these skip.
 */
async function openPlaying(page: Page) {
  await page.goto("/film");
  const plays = await page
    .waitForFunction(
      () =>
        (document.querySelector("video")?.currentTime ?? 0) > 0.2 ||
        document.documentElement.dataset.film === "end",
      undefined,
      { timeout: 10_000 },
    )
    .then(() => page.evaluate(() => document.documentElement.dataset.film !== "end"));
  test.skip(!plays, "this browser build can't play H.264 video");
}

test.describe("Film", () => {
  test("is a page of its own, linked from the header, and old Lab links land on it", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Film", exact: true }).click();
    await expect(page).toHaveURL(/\/film$/);
    await expect(page.getByRole("heading", { name: "Peckless in half a minute" })).toBeAttached();

    await page.goto("/lab");
    await expect(page).toHaveURL(/\/film$/);
    await expect(page.getByRole("heading", { name: "Peckless in half a minute" })).toBeAttached();
  });

  test("plays on its own, muted and inline, and the page tells the story", async ({ page }) => {
    const writes = watchWrites(page);
    await openPlaying(page);
    await expect(video(page)).toHaveJSProperty("muted", true);
    await expect(video(page)).toHaveAttribute("playsinline", "");
    // The opening card is the page's own text, on the video's clock.
    await expect(page.getByText(/the same slip/)).toBeVisible({ timeout: 5000 });
    await expect(page.getByText("Your fingers")).toBeVisible({ timeout: 6000 });
    expect(await video(page).evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(2);
    // The app's header steps aside while the film plays.
    await expect(page.locator("html")).toHaveAttribute("data-film", "playing");
    expect(writes).toEqual([]);
  });

  test("can be paused, heard, and skipped to its end, which is the page", async ({ page }) => {
    await openPlaying(page);
    await expect(page.getByText(/the same slip/)).toBeVisible({ timeout: 5000 });

    await page.getByRole("button", { name: "Pause" }).click();
    const at = await video(page).evaluate((v: HTMLVideoElement) => v.currentTime);
    await page.waitForTimeout(600);
    expect(await video(page).evaluate((v: HTMLVideoElement) => v.currentTime)).toBe(at);
    await page.getByRole("button", { name: "Play" }).click();
    await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();

    await page.getByRole("button", { name: "Sound off" }).click();
    await expect(video(page)).toHaveJSProperty("muted", false);
    await expect(page.getByRole("button", { name: "Sound on" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await page.getByRole("button", { name: "Skip" }).click();
    await expect(page.getByRole("button", { name: "Start typing" })).toBeVisible();
    await expect(page.getByText("Practise what slows you down.")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-film", "end");
    await expect(page.getByRole("button", { name: "Skip" })).toBeHidden();

    await page.getByRole("button", { name: "Watch again" }).click();
    await expect(page.getByText(/the same slip/)).toBeVisible({ timeout: 5000 });
  });

  test("starts a Flow run from its end", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/film");
    // With reduced motion nothing moves on its own: the page opens on its last card.
    await expect(page.getByRole("button", { name: "Watch the film" })).toBeVisible();
    expect(await video(page).evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
    // And the film isn't fetched until someone asks for it.
    await expect(video(page)).toHaveAttribute("preload", "none");
    expect(await video(page).evaluate((v: HTMLVideoElement) => v.readyState)).toBe(0);
    await page.getByRole("button", { name: "Start typing" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(
      page
        .getByRole("radio", { name: "Flow", exact: true })
        .or(page.getByRole("button", { name: "Flow", exact: true })),
    ).toBeVisible();
    await expect(page.locator("html")).not.toHaveAttribute("data-film", /.*/);
  });
});
