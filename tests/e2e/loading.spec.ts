import { expect, test } from "@playwright/test";
import pg from "pg";
import { another, owner } from "./help";

/** Puts many items in a demo shop, as a real shop has. */
async function fill(shop: number, n: number) {
  const db = new pg.Client({ connectionString: process.env.E2E_ADMIN_URL });
  await db.connect();
  await db.query(`with b as (select business_id as id from users where phone = $1), p as (insert into products (business_id, name, unit, word, rate, gst_bp, category)
    select b.id, 'Zinc handle ' || lpad(n::text, 3, '0'), 'each', 'piece', 1000, 1800, 'Zinc' from b, generate_series(1, $2::int) n returning id, business_id)
    insert into stock_items (business_id, product_id) select business_id, id from p`, [String(9_000_000_000 + shop), n]);
  await db.end();
}

test("a page shows at once with grey shapes, then its data", async ({ page }) => {
  await owner(page, 19);
  await page.waitForLoadState("networkidle"); // the menu has fetched its skeletons
  let go = () => {};
  const held = new Promise<void>((r) => { go = r; });
  await page.route((u) => u.pathname === "/customers", async (r) => {
    if (!r.request().headers()["next-router-prefetch"]) await held;
    await r.continue();
  });
  await page.getByRole("link", { name: "Parties", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Parties", exact: true })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Opening" })).toHaveCount(1);
  await expect(page.locator(".bones .row").first()).toBeAttached();
  await expect(page.getByText("Ramesh Contractor").filter({ visible: true })).toHaveCount(0);
  go();
  await expect(page.getByText("Ramesh Contractor").filter({ visible: true }).first()).toBeVisible();
  await expect(page.locator(".bones")).toHaveCount(0);
});

test("a long stock list comes in parts, is searched whole, and keeps its place", async ({ page, browser }) => {
  await fill(20, 170);
  await owner(page, 20);
  await page.goto("/stock");
  const rows = page.getByRole("main").getByRole("link", { name: /Zinc handle/ });
  await expect(rows.first()).toBeVisible();
  expect(await rows.count()).toBeLessThan(110);

  // Search reaches an item that is not on screen yet
  const box = page.getByLabel("Item name, like 18 ply");
  await box.fill("zinc 169");
  await expect(rows.first()).toContainText("Zinc handle 169");
  await box.fill("");

  const last = page.getByRole("link", { name: /Zinc handle 170/ });
  await expect(async () => {
    await page.mouse.wheel(0, 4000);
    await expect(last).toBeInViewport({ timeout: 200 });
  }).toPass();
  await last.click();
  await expect(page.getByRole("heading", { name: "Zinc handle 170" })).toBeVisible();
  await page.goBack();
  await expect(last).toBeInViewport();

  // The parts are closed to others, and to a screen that still shows another shop
  expect((await page.request.get("/api/stock")).status()).toBe(409);
  const nobody = await (await browser.newContext()).newPage();
  expect((await nobody.request.get("/api/stock", { maxRedirects: 0 })).status()).toBe(401);
  const shop = (await page.locator("[data-shop]").getAttribute("data-shop"))!, stranger = await another(browser, 24);
  expect((await stranger.request.get("/api/stock", { headers: { "x-shop": shop } })).status()).toBe(409);
});
