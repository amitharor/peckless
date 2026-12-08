import { expect, type Page } from "@playwright/test";

/** CSS Modules hash class names; match on the readable part. */
export const cls = (name: string) => `[class*="_${name}_"]`;

/** The text on screen: Flow and Drill use the first, Learn the last. */
export const flowText = (page: Page) => page.locator("[data-practice-text]").first();
export const learnText = (page: Page) => page.locator("[data-practice-text]").last();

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
      learn?: { version: number; data: { xp?: number; totals?: { keys: number } } };
    };
    return body.learn ?? null;
  });
}

/** Opens Learn and presses the first key of lesson one: one finished screen. */
export async function finishFindF(page: Page) {
  await page.getByRole("button", { name: "Learn", exact: true }).click();
  // Enter walks from the course map through the lesson intro to the first screen.
  await expect(async () => {
    await page.keyboard.press("Enter");
    // The lesson label, not practice words that happen to read "find f".
    await expect(page.getByText("Lesson 1 · Find F")).toBeVisible({ timeout: 700 });
  }).toPass();
  await page.keyboard.press("f");
  await expect(page.getByRole("heading", { name: "You found it." })).toBeVisible();
}
