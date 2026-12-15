import { expect, type Page } from "@playwright/test";

/** CSS Modules hash class names; match on the readable part. */
export const cls = (name: string) => `[class*="_${name}_"]`;

/** The text on screen in Flow, Drill and Code. */
export const flowText = (page: Page) => page.locator("[data-practice-text]").first();

export async function openApp(page: Page, path = "/") {
  await page.goto(path);
  await expect(flowText(page).locator("span").first()).toBeVisible();
}

export async function targetOf(page: Page): Promise<string> {
  return (await flowText(page).textContent()) ?? "";
}

/** Creates an account through the test only email route and loads it. */
export async function signUp(page: Page, email: string) {
  await page.goto("/");
  const status = await page.evaluate(async (address) => {
    const response = await fetch("/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: address, password: "correct horse 1", name: "Test Typist" }),
    });
    return response.status;
  }, email);
  expect(status).toBe(200);
  await page.reload();
  await expect(page.getByRole("button", { name: "Test", exact: true })).toBeVisible();
}

export async function signIn(page: Page, email: string) {
  await page.goto("/");
  const status = await page.evaluate(async (address) => {
    const response = await fetch("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: address, password: "correct horse 1" }),
    });
    return response.status;
  }, email);
  expect(status).toBe(200);
  await page.reload();
}

export const freshEmail = () => `typist-${Date.now()}-${Math.floor(Math.random() * 1e9)}@test.dev`;

/** The Learn document as the server holds it. */
export async function serverLearn(page: Page) {
  return page.evaluate(async () => {
    const response = await fetch("/api/data");
    const body = (await response.json()) as {
      learn?: {
        version: number;
        data: { xp?: number; totals?: { keys: number }; touch?: { lessons: number } };
      };
    };
    return body.learn ?? null;
  });
}

/** Opens Learn, finds home by feel, and types the first lesson through. */
export async function finishLesson(page: Page) {
  await page.getByRole("button", { name: "Learn", exact: true }).click();
  const hands = page.getByRole("region", { name: "Where your hands go" });
  if (await hands.isVisible().catch(() => false)) {
    await page.keyboard.press("f");
    await page.keyboard.press("j");
  }
  const words = page.locator("[data-learn-text]");
  await expect(words.locator("span").first()).toBeVisible();
  const text = (await words.textContent()) ?? "";
  // A lesson only counts as a run past 2 seconds (MIN_RUN_MS), so type at a
  // pace that clears it on any machine rather than racing to finish.
  await page.keyboard.type(text, {
    delay: Math.max(15, Math.ceil(3000 / Math.max(1, text.length - 1))),
  });
  await expect(page.getByText(/^Last lesson:/)).toBeVisible();
  return text;
}
