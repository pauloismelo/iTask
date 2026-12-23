import { defineConfig, devices } from "@playwright/test";
import { BASE_URL } from "./tests/e2e/settings";

// Each size is a run of its own, on a new database: the first Administrator can only be invited once.
const size = process.env.E2E_SIZE === "phone" ? "phone" : "desktop";

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: `test-results/${size}`,
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: "list",
  use: { baseURL: BASE_URL, trace: "retain-on-failure" },
  projects: [
    {
      name: size,
      use: {
        ...devices[size === "phone" ? "Pixel 7" : "Desktop Chrome"],
        // CI uses the Chrome that comes with the runner. Elsewhere, Playwright's own Chromium.
        channel: process.env.CI ? "chrome" : undefined,
      },
    },
  ],
  webServer: {
    command: "tsx tests/e2e/server.ts",
    url: `${BASE_URL}/sign-in`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
