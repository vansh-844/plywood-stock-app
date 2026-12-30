import { defineConfig, devices } from "@playwright/test";

/**
 * Browser tests against the built app and a database of their own, made fresh each run.
 *   npm run build && npm run test:e2e
 * CHROME_PATH points at an installed Chrome. Without it, run `npx playwright install chromium` once.
 */
const admin = new URL(process.env.TEST_ADMIN_URL ?? "postgres://postgres:postgres@localhost:5432/postgres");
admin.pathname = "/shop_e2e";
const app = new URL(admin);
app.username = "shop_app";
app.password = "dev-only";
process.env.E2E_ADMIN_URL = admin.href;

const launchOptions = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  workers: 3,
  timeout: 45_000,
  expect: { timeout: 7_000 },
  reporter: [["list"]],
  globalTeardown: "./tests/e2e/teardown.ts",
  use: { baseURL: "http://localhost:3100", locale: "en-IN", timezoneId: "Asia/Kolkata", screenshot: "only-on-failure", trace: "retain-on-failure", launchOptions },
  projects: [
    { name: "laptop", testMatch: /(laptop|admin|addresses|loading)\.spec/, use: { viewport: { width: 1280, height: 800 } } },
    { name: "phone", testMatch: /phone\.spec/, use: { ...devices["Pixel 7"], viewport: { width: 390, height: 780 }, launchOptions } },
  ],
  webServer: [{
    command: "npx tsx --conditions=react-server tests/e2e/prepare.ts && npx next start -p 3100",
    url: "http://localhost:3100/sign-in",
    env: { DATABASE_ADMIN_URL: admin.href, DATABASE_URL: app.href, DATABASE_POOL: "10" },
    timeout: 60_000,
  }, {
    // The same app and database with an address for shops and one for the super admin. Chrome opens *.localhost on this computer
    command: "npx next start -p 3101",
    url: "http://localhost:3101/api/pulse",
    env: { DATABASE_URL: app.href, SHOP_HOST: "portal.localhost:3101", ADMIN_HOST: "super.localhost:3101" },
    timeout: 60_000,
  }],
});
