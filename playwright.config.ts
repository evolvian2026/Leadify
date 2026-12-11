import { defineConfig, devices } from "@playwright/test";

const port = 4173;
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** End-to-end tests run against the built static site, as GitHub Pages serves it. Run `npm run build` first. */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${port}${base}/`,
    trace: "off",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } }, testIgnore: /mobile\.spec/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /mobile\.spec/ },
  ],
  webServer: {
    command: "node e2e/serve.mjs",
    url: `http://localhost:${port}${base}/`,
    reuseExistingServer: !process.env.CI,
    env: { PORT: String(port), NEXT_PUBLIC_BASE_PATH: base },
  },
});
