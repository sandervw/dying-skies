import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://localhost:5173";

/** Runs the use-case specs at desktop and phone widths. */
export default defineConfig({
  testDir: ".",
  testMatch: "**/*.spec.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: "list",
  // The 90-second limit is the CEO's; make tests faster instead.
  globalTimeout: 90_000,
  // Some use cases wait 30 seconds for the Counter.
  timeout: 90_000,
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: "npm run db:migrate:local && npm run dev",
    url: `${baseURL}/api/health`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
