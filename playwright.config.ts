import { defineConfig, devices } from "@playwright/test";

const PORT = 4173;
const chromePath = process.env.CHROME_PATH;
/** Limit the run with BROWSERS=chromium,firefox. All three by default. */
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
};

export default defineConfig({
  testDir: "e2e",
  // A Flow test runs its full 30 seconds on a real clock.
  timeout: 60_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: Object.entries(browsers)
    .filter(([name]) => wanted.includes(name))
    .map(([name, use]) => ({ name, use })),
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
