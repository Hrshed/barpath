import { defineConfig, devices } from "@playwright/test";
const base = process.env.BASE_PATH || "/";
const pages = process.env.PAGES_TEST === "1";
export default defineConfig({
  testDir: "./tests/browser",
  timeout: 60000,
  expect: { timeout: 10000 },
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: `http://127.0.0.1:4173${base}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: { args: ["--enable-unsafe-webgpu"] },
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 960 },
        channel: "chromium",
      },
    },
  ],
  webServer: {
    command: pages
      ? "node scripts/serve-pages.mjs"
      : "npm run preview -- --port 4173",
    url: `http://127.0.0.1:4173${base}`,
    reuseExistingServer: !process.env.CI && !pages,
  },
});
