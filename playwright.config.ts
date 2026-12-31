import { defineConfig, devices } from "@playwright/test";

const PORT = 4173;
const chromePath = process.env.CHROME_PATH;
/**
 * Limit the run with BROWSERS=chromium,firefox. The three desktop engines by
 * default; add mobile-webkit or mobile-chromium for the phone suite.
 */
const wanted = (process.env.BROWSERS ?? "chromium,firefox,webkit").split(",");

const browsers = {
  chromium: {
    ...devices["Desktop Chrome"],
    ...(chromePath
      ? { launchOptions: { executablePath: chromePath, args: ["--no-sandbox"] } }
      : {}),
  },
  firefox: devices["Desktop Firefox"],
  webkit: devices["Desktop Safari"],
  "mobile-webkit": devices["iPhone 14 Pro"],
  "mobile-chromium": {
    ...devices["iPhone 14 Pro"],
    defaultBrowserType: "chromium" as const,
    ...(chromePath
      ? { launchOptions: { executablePath: chromePath, args: ["--no-sandbox"] } }
      : {}),
  },
};

export default defineConfig({
  testDir: "e2e",
  // A Flow test runs its full 30 seconds on a real clock.
  timeout: 60_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: Object.entries(browsers)
    .filter(([name]) => wanted.includes(name))
    .map(([name, use]) => ({
      name,
      use,
      ...(name.startsWith("mobile-")
        ? { testMatch: "**/mobile.spec.ts" }
        : { testIgnore: "**/mobile.spec.ts" }),
    })),
  webServer: {
    // Serves the built app and the API. Needs DATABASE_URL and a built dist.
    command: "pnpm exec tsx scripts/local_server.ts",
    port: PORT,
    reuseExistingServer: !process.env.CI,
    env: {
      PORT: String(PORT),
      BETTER_AUTH_URL: `http://localhost:${PORT}`,
      BETTER_AUTH_SECRET:
        process.env.BETTER_AUTH_SECRET ?? "end-to-end-tests-only-secret-0123456789",
      PECKLESS_TEST_AUTH: "1",
    },
  },
});
