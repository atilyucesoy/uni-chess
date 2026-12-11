import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: [
    "browser.spec.ts",
    "presentation.spec.ts",
    "late-entry.spec.ts",
    "online-sandbox.spec.ts",
    "rating-draft-ui.spec.ts",
    "knockout-ui.spec.ts",
    "round-robin-manage.spec.ts",
    "multi-club.spec.ts",
  ],
  fullyParallel: false,
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: "http://127.0.0.1:3099",
    headless: true,
    trace: "retain-on-failure",
    viewport: { width: 1440, height: 1000 },
  },
  webServer: [
    {
      command: "node --import tsx scripts/test-server.ts",
      url: "http://127.0.0.1:3099/api/health",
      reuseExistingServer: false,
      timeout: 30000,
    },
    {
      command: "node --import tsx scripts/test-server.ts --production",
      url: "https://127.0.0.1:3100/api/health",
      ignoreHTTPSErrors: true,
      reuseExistingServer: false,
      timeout: 30000,
    },
  ],
});
