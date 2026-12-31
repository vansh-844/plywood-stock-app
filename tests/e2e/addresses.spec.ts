import { expect, test } from "@playwright/test";
import { owner, phoneOf, superAdmin } from "./help";

/** The second server of playwright.config.ts, which has the two names. */
const SHOP = "http://portal.localhost:3101", ADMIN = "http://super.localhost:3101", OLD = "http://localhost:3101";
/** A save from the page itself, as its own buttons do it. */
const post = (name: string, data: object) => fetch(`/api/do/${name}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) }).then((r) => r.status);

test.describe("at the shops' address", () => {
  test.use({ baseURL: SHOP });
  test("an owner works, and nothing of the super admin is there", async ({ page }) => {
    await owner(page, 18);
    await page.goto("/customers");
    await expect(page).toHaveURL(`${SHOP}/customers`);
    for (const path of ["/admin", "/admin/sign-in", "/admin/me"]) {
      expect((await page.goto(path))!.status(), path).toBe(404);
      await expect(page.getByRole("heading", { name: "This page is not here" })).toBeVisible();
    }
    for (const name of ["signInAdmin", "openShop", "createShop"])
      expect(await page.evaluate(`(${post})("${name}", {})`), name).toBe(404);
  });
});

test.describe("at the super admin's address", () => {
  test.use({ baseURL: ADMIN });
  test("the super admin signs in, works in a shop and stays there", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(`${ADMIN}/admin/sign-in`);
    await expect(page.getByRole("link", { name: "I work in a shop" })).toHaveAttribute("href", "//portal.localhost:3101/sign-in");
    for (const name of ["signInOwner", "signInPin", "addThisDevice"])
      expect(await page.evaluate(`(${post})("${name}", {})`), name).toBe(404);
    await superAdmin(page);
    await page.getByRole("link", { name: /^Manage/ }).first().click();
    await page.getByRole("button", { name: "Work in this shop" }).click();
    await expect(page.getByRole("link", { name: "All shops", exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Parties", exact: true }).click();
    await expect(page).toHaveURL(`${ADMIN}/customers`);
    await page.getByRole("link", { name: "All shops", exact: true }).click();
    await expect(page.getByRole("heading", { name: "All shops", exact: true })).toBeVisible();
    await page.goto("/admin/me");
    await page.getByRole("button", { name: /Sign out/ }).click();
    await expect(page).toHaveURL(`${ADMIN}/admin/sign-in`);
  });
});

test("the old address sends each page to its new one", async ({ page }) => {
  await page.goto(`${OLD}/customers?q=a`);
  await expect(page).toHaveURL(`${SHOP}/sign-in`);
  await page.goto(`${OLD}/admin`);
  await expect(page).toHaveURL(`${ADMIN}/admin/sign-in`);
  await page.getByRole("link", { name: "I work in a shop" }).click();
  await expect(page).toHaveURL(`${SHOP}/sign-in`);
});

test("behind a proxy, the name it passes counts, also for the check that a save comes from our own page", async ({ request }) => {
  const at = (h: string) => ({ "x-forwarded-host": h });
  expect((await request.get(`${OLD}/admin/sign-in`, { headers: at("portal.localhost:3101") })).status()).toBe(404);
  expect((await request.get(`${OLD}/admin/sign-in`, { headers: at("super.localhost:3101") })).status()).toBe(200);
  const save = (origin: string) => request.post(`${OLD}/api/do/signInOwner`, { headers: { ...at("portal.localhost:3101"), origin }, data: { phone: phoneOf(18), password: "wrong", label: "" } });
  expect((await save(SHOP)).status()).toBe(400); // let in, wrong password
  expect((await save("http://elsewhere.example")).status()).toBe(403);
});
