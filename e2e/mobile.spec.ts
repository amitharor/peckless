import { expect, type Page, test } from "@playwright/test";
import { cls, flowText, openApp, targetOf } from "./helpers.js";

/**
 * Elements that stick out past the right edge of the window. The page clips
 * sideways overflow, so the document never gets wider and scrollWidth can't
 * show it; measure the boxes instead. Anything inside its own scroller or
 * clipping box is deliberate and skipped.
 */
async function overflowing(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const contained = (element: Element) => {
      for (let at = element.parentElement; at && at !== document.body; at = at.parentElement) {
        if (getComputedStyle(at).overflowX !== "visible") return true;
      }
      return false;
    };
    const found: string[] = [];
    for (const element of document.body.querySelectorAll("*")) {
      const box = element.getBoundingClientRect();
      if (box.width === 0 || box.right <= width + 1) continue;
      if (getComputedStyle(element).visibility === "hidden" || contained(element)) continue;
      found.push(`${element.tagName.toLowerCase()}.${String(element.className).slice(0, 40)}`);
    }
    return found;
  });
}

async function noOverflow(page: Page) {
  expect(await overflowing(page)).toEqual([]);
}

/**
 * The glass layer's own checks: its pieces never overlap each other or the
 * large title at rest, every control is at least 44 points, and no tab
 * label is cut short.
 */
async function glassProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    const nav = document.querySelector('nav[aria-label="Sections"]');
    const group = document.querySelector('[role="group"][aria-label="Settings and account"]');
    const title = document.querySelector("main h1");
    if (!nav || !group) return ["no glass layer"];
    const meets = (a: DOMRect, b: DOMRect) =>
      a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    const navBox = nav.getBoundingClientRect();
    const groupBox = group.getBoundingClientRect();
    if (meets(navBox, groupBox)) problems.push("tab bar meets the toolbar");
    if (title && window.scrollY < 4) {
      const range = document.createRange();
      range.selectNodeContents(title);
      const text = range.getBoundingClientRect();
      if (meets(text, groupBox)) problems.push("title meets the toolbar");
      if (meets(text, navBox)) problems.push("title meets the tab bar");
    }
    for (const button of [...nav.querySelectorAll("button"), ...group.querySelectorAll("button")]) {
      const box = button.getBoundingClientRect();
      if (box.width === 0) continue;
      if (box.width < 43.5 || box.height < 43.5)
        problems.push(`${button.getAttribute("aria-label")} is ${box.width}×${box.height}`);
    }
    for (const label of nav.querySelectorAll("button > span")) {
      const span = label as HTMLElement;
      if (span.offsetWidth > 0 && span.scrollWidth > span.clientWidth + 1)
        problems.push(`${span.textContent} is cut short`);
    }
    return problems;
  });
}

const tabs = (page: Page) => page.getByRole("navigation", { name: "Sections" });

async function openPhone(page: Page, path = "/") {
  await page.goto(path);
  await expect(tabs(page)).toBeVisible();
}

/** A key press with nothing focused: what only a hardware keyboard can send. */
async function pressHardwareKey(page: Page) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("k");
}

test.describe("phone app", () => {
  // Safari 27.1's viewports on iPhone Duo (from WebKit), then phones.
  for (const viewport of [
    { width: 382, height: 580 }, // outer display, upright
    { width: 594, height: 368 }, // outer display, sideways
    { width: 669, height: 867 }, // inner display, upright
    { width: 951, height: 585 }, // inner display, sideways
    { width: 385, height: 571 }, // inner display, two apps side by side
    { width: 320, height: 568 },
    { width: 393, height: 852 },
  ]) {
    test(`every tab fits ${viewport.width} × ${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await openPhone(page);
      for (const name of ["Today", "Progress", "Weak spots", "Runs"]) {
        await tabs(page).getByRole("button", { name }).click();
        await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
        await noOverflow(page);
        expect(await glassProblems(page)).toEqual([]);
      }
      await page.getByRole("button", { name: "Settings" }).click();
      await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
      await noOverflow(page);
    });
  }

  test("bars follow the screen's shape, as on iPhone Duo in Safari", async ({ page }) => {
    const rail = async () => {
      const box = await tabs(page).boundingBox();
      const width = await page.evaluate(() => document.documentElement.clientWidth);
      const height = await page.evaluate(() => document.documentElement.clientHeight);
      if (!box) throw new Error("no tab bar");
      // A rail sits on the trailing edge and runs down it; the capsule
      // floats along the bottom.
      if (box.x > width / 2 && box.height > box.width) return "side";
      if (box.width > box.height && box.y > height / 2) return "bottom";
      return "other";
    };
    // In Safari, which keeps the outer display's trailing column for its own
    // buttons, the capsule floats above its address bar; as a home screen
    // app this is the rail (layout.test.ts).
    await page.setViewportSize({ width: 382, height: 580 });
    await openPhone(page);
    expect(await rail()).toBe("bottom");
    await page.setViewportSize({ width: 594, height: 368 });
    await expect.poll(rail).toBe("side");
    await page.setViewportSize({ width: 951, height: 585 });
    await expect.poll(rail).toBe("side");
    await page.setViewportSize({ width: 669, height: 867 });
    await expect.poll(rail).toBe("bottom");
    await page.setViewportSize({ width: 393, height: 852 });
    await expect.poll(rail).toBe("bottom");
  });

  test("a wide screen splits into two panes at the hinge", async ({ page }) => {
    await page.setViewportSize({ width: 951, height: 585 });
    await openPhone(page, "/runs");
    const runs = page.locator("#runs");
    await expect(runs).toBeVisible();
    const box = await runs.boundingBox();
    // The detail pane starts past the middle of the screen, where the fold is.
    expect(box?.x ?? 0).toBeGreaterThan(951 / 2);
    await page.setViewportSize({ width: 669, height: 867 });
    await expect.poll(async () => (await runs.boundingBox())?.x ?? 0).toBeLessThan(100);
  });

  test("opening the Duo re-lays the app for the inner display", async ({ page }) => {
    // Closed, as a home screen app on the outer display.
    await page.setViewportSize({ width: 466, height: 678 });
    await openPhone(page, "/runs");
    const runs = page.locator("#runs");
    await expect(runs).toBeVisible();
    await expect.poll(async () => (await runs.boundingBox())?.x ?? 0).toBeLessThan(100);
    // Opened and held sideways: two panes, the run list past the hinge.
    await page.setViewportSize({ width: 890, height: 626 });
    await expect.poll(async () => (await runs.boundingBox())?.x ?? 0).toBeGreaterThan(890 / 2);
    // Closed again.
    await page.setViewportSize({ width: 466, height: 678 });
    await expect.poll(async () => (await runs.boundingBox())?.x ?? 0).toBeLessThan(100);
  });

  test("typing stays locked until a hardware keyboard is proved", async ({ page }) => {
    await openPhone(page);
    await expect(page.getByRole("heading", { name: "Connect a keyboard" })).toBeVisible();
    await expect(page.locator("[data-typing-input]")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Start/ })).toHaveCount(0);

    // Typing into a field could be the on screen keyboard: it proves nothing.
    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByRole("dialog", { name: "Settings" }).getByRole("searchbox").fill("caret");
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Connect a keyboard" })).toBeVisible();

    await pressHardwareKey(page);
    await expect(page.getByText("Keyboard connected")).toBeVisible();
    await expect(page.getByRole("button", { name: "Start Flow" })).toBeVisible();
  });

  test("a run from a hardware keyboard is scored and kept", async ({ page }) => {
    await openPhone(page);
    await pressHardwareKey(page);
    await page.keyboard.press("Enter");
    const typing = page.getByRole("dialog", { name: "Typing" });
    await expect(typing).toBeVisible();
    await expect(page.locator("[data-typing-input]")).toHaveAttribute("inputmode", "none");
    await typing.getByRole("radio", { name: "15s" }).click();
    await page.locator("[data-typing-input]").focus();
    const target = await targetOf(page);
    await page.keyboard.type(target.slice(0, 5));
    const count = await flowText(page).locator(cls("correct")).count();
    expect(count).toBeGreaterThan(0);
    // Folding or turning the phone mid run keeps the run where it was.
    await page.setViewportSize({ width: 852, height: 393 });
    await expect(flowText(page).locator(cls("correct"))).toHaveCount(count);
    expect(await targetOf(page)).toBe(target);
    await page.keyboard.type(target.slice(5, 40), { delay: 30 });
    await expect(page.getByRole("region", { name: "Your result" })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator(cls("bigNumber"))).toHaveText("32");
    await page.setViewportSize({ width: 320, height: 568 });
    await typing.getByRole("button", { name: "Close", exact: true }).click();
    await tabs(page).getByRole("button", { name: "Runs" }).click();
    await expect(page.getByRole("list", { name: "Run history" })).toContainText("32");
    await noOverflow(page);
  });

  test("restart in a run takes a second tap", async ({ page }) => {
    await openPhone(page);
    await pressHardwareKey(page);
    await page.getByRole("button", { name: "Start Flow" }).click();
    await page.locator("[data-typing-input]").focus();
    await page.keyboard.type((await targetOf(page)).slice(0, 5));
    const count = await flowText(page).locator(cls("correct")).count();
    expect(count).toBeGreaterThan(0);
    await page.getByRole("button", { name: "Restart" }).click();
    await page.getByRole("button", { name: "Keep going" }).click();
    await expect(flowText(page).locator(cls("correct"))).toHaveCount(count);
    await page.getByRole("button", { name: "Restart" }).click();
    await page.getByRole("button", { name: "Tap again to restart" }).click();
    await expect(flowText(page).locator(cls("correct"))).toHaveCount(0);
  });

  test("the tab bar minimizes on a scroll down and returns on a scroll up", async ({ page }) => {
    // Mobile WebKit has no wheel, so scroll the page in steps as a swipe would.
    const scroll = async (by: number) => {
      for (let step = 0; step < 6; step += 1) {
        await page.evaluate((amount) => window.scrollBy(0, amount), by / 6);
        await page.waitForTimeout(40);
      }
    };
    await page.setViewportSize({ width: 393, height: 852 });
    await openPhone(page, "/progress");
    await expect(page.locator("#activity")).toBeVisible();
    const tabButtons = tabs(page).getByRole("button");
    await expect(tabButtons.filter({ visible: true })).toHaveCount(4);
    await scroll(900);
    await expect(tabs(page)).toHaveAttribute("data-minimized");
    // Only the current tab stays, still a full size control.
    await expect(tabButtons.filter({ visible: true })).toHaveCount(1);
    expect(await glassProblems(page)).toEqual([]);
    await scroll(-300);
    await expect(tabs(page)).not.toHaveAttribute("data-minimized");
    // A tap on the minimized tab brings the rest back too.
    await scroll(900);
    await expect(tabs(page)).toHaveAttribute("data-minimized");
    await tabButtons.filter({ visible: true }).click();
    await expect(tabButtons.filter({ visible: true })).toHaveCount(4);
    await expect(page.getByRole("heading", { level: 1, name: "Progress" })).toBeAttached();
  });

  test("a sheet closes with its Close symbol, Escape, or a swipe down", async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    // Measured where it rests, not partway through rising.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openPhone(page);
    const settings = page.getByRole("dialog", { name: "Settings" });
    await page.getByRole("button", { name: "Settings" }).click();
    await expect(settings).toBeVisible();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect(settings).toHaveCount(0);
    await page.getByRole("button", { name: "Settings" }).click();
    await expect(settings).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(settings).toHaveCount(0);
    await page.getByRole("button", { name: "Settings" }).click();
    await expect(settings).toBeVisible();
    const bar = settings.locator("header").first();
    const box = await bar.boundingBox();
    if (!box) throw new Error("no sheet toolbar");
    await page.mouse.move(box.x + box.width / 2, box.y + 10);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + 120, { steps: 6 });
    await page.mouse.move(box.x + box.width / 2, box.y + 260, { steps: 6 });
    await page.mouse.up();
    await expect(settings).toHaveCount(0);
  });

  test("with Increase Contrast the glass turns solid", async ({ page }) => {
    await page.emulateMedia({ contrast: "more" });
    await openPhone(page);
    const look = await tabs(page).evaluate((nav) => {
      const style = getComputedStyle(nav);
      return { background: style.backgroundColor, filter: style.backdropFilter };
    });
    expect(look.filter).toBe("none");
    expect(look.background).not.toMatch(/rgba|color\(/);
  });

  test("each tab has its own address", async ({ page }) => {
    await openPhone(page, "/weak-spots");
    await expect(page.getByRole("heading", { level: 1, name: "Weak spots" })).toBeVisible();
    await tabs(page).getByRole("button", { name: "Runs" }).click();
    await expect(page).toHaveURL(/\/runs$/);
    await page.goBack();
    await expect(page.getByRole("heading", { level: 1, name: "Weak spots" })).toBeVisible();
    await openPhone(page, "/stats");
    await expect(page.getByRole("heading", { level: 1, name: "Progress" })).toBeVisible();
  });

  test("it installs as a full screen app", async ({ page, request }) => {
    await openPhone(page);
    const manifest = await (await request.get("/manifest.webmanifest")).json();
    expect(manifest.display).toBe("standalone");
    expect((await request.get("/apple-touch-icon.png")).ok()).toBe(true);
  });

  test("the overflow check catches a box that sticks out", async ({ page }) => {
    await openPhone(page);
    await page.evaluate(() => {
      const wide = document.createElement("div");
      wide.style.width = "2000px";
      wide.style.height = "1px";
      document.body.append(wide);
    });
    expect(await overflowing(page)).toHaveLength(1);
  });

  test("a mouse at tablet width keeps the desktop app", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 1000, height: 800 },
      hasTouch: false,
      isMobile: false,
    });
    const page = await context.newPage();
    await openApp(page);
    await expect(tabs(page)).toHaveCount(0);
    await noOverflow(page);
    await page.goto("/runs");
    await expect(page).toHaveURL(/\/stats$/);
    await context.close();
  });
});
