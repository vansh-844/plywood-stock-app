import { expect, test, type Page } from "@playwright/test";
import { add, another, newBill, openCustomer, owner, phoneOf, superAdmin, worker } from "./help";

/** Every demo shop has the same name, so shops made here get their own. */
async function newShop(page: Page, name: string, phone: string) {
  await page.goto("/admin/shops/new");
  await page.getByLabel("Shop name").fill(name);
  await page.getByLabel("State").selectOption("Maharashtra");
  await page.getByLabel("Owner's name").fill("Meena");
  await page.getByLabel("Owner's phone number").fill(phone);
  await page.getByLabel("Password for the owner").fill("first-pass-1");
  await page.getByLabel("PIN for the owner").fill("2468");
  await page.getByRole("button", { name: "Create shop" }).click();
}
async function signInAs(page: Page, phone: string, password: string) {
  await page.goto("/sign-in");
  await page.getByRole("button", { name: /Owner: sign in/ }).click();
  await page.getByLabel("Phone number").fill(phone);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test("the super admin creates a shop, its owner signs in, forgets the password and gets a new one", async ({ page, browser }) => {
  await superAdmin(page);
  await newShop(page, "Pune Doors", phoneOf(1)); // the phone of a demo owner
  await expect(page.getByRole("alert").filter({ hasText: "already uses this phone number" })).toBeVisible();
  await page.getByLabel("Owner's phone number").fill("80000 00001");
  await page.getByRole("button", { name: "Create shop" }).click();
  await expect(page.getByText("The shop is ready. Meena can sign in now")).toBeVisible();
  await expect(page.getByText("Maharashtra")).toBeVisible();

  const his = await (await browser.newContext()).newPage();
  await signInAs(his, "8000000001", "first-pass-1");
  await expect(his.getByRole("link", { name: "Meena" })).toBeVisible();
  await expect(his.getByRole("link", { name: "All shops", exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: /Meena/ }).click();
  await page.getByLabel(/New password/).fill("second-pass-2");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved Meena")).toBeVisible();
  await his.goto("/customers");
  await expect(his).toHaveURL(/sign-in/);
  await signInAs(his, "8000000001", "first-pass-1").catch(() => {});
  await expect(his.getByRole("alert").filter({ hasText: "Wrong phone number or password" })).toBeVisible();
  await his.getByLabel("Password").fill("second-pass-2");
  await his.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(his.getByRole("link", { name: "Meena" })).toBeVisible();

  // Switched off: out at once, and back when it is on again. From a quiet page: Reports may still ask for figures, and would go to sign-in by itself
  await his.goto("/settings");
  await expect(his.getByRole("button", { name: /Sign out/ })).toBeVisible();
  await page.getByRole("button", { name: "Switch off", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Switch off", exact: true }).click();
  await expect(page.getByRole("button", { name: "Switch on" })).toBeVisible();
  await his.goto("/customers");
  await expect(his).toHaveURL(/sign-in/);
  await his.getByRole("button", { name: "Meena" }).click();
  await his.getByLabel("PIN", { exact: true }).fill("2468");
  await his.getByRole("button", { name: "Open" }).click();
  await expect(his.getByRole("alert").filter({ hasText: "This shop is switched off" })).toBeVisible();
  await page.getByRole("button", { name: "Switch on" }).click();
  await expect(page.getByRole("button", { name: "Switch off", exact: true })).toBeVisible();
  await his.getByLabel("PIN", { exact: true }).fill("2468");
  await his.getByRole("button", { name: "Open" }).click();
  await expect(his.getByRole("link", { name: "Meena" })).toBeVisible();
  await his.context().close();
});

test("the super admin works in a shop like its owner, and the owner sees who did it", async ({ page, browser }) => {
  await superAdmin(page);
  await newShop(page, "Nashik Ply", "8000000002");
  await page.getByRole("button", { name: "Shop details" }).click();
  await expect(page.getByLabel("Shop name")).toHaveValue("Nashik Ply");
  await page.getByLabel("Address").fill("Main Road, Nashik");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved. New bills use this.")).toBeVisible();

  await page.goto("/customers/new");
  await page.getByLabel("Name", { exact: true }).fill("Kiran Works");
  await page.getByRole("button", { name: /Save/ }).click();
  await expect(page.getByRole("heading", { name: "Kiran Works", level: 1 })).toBeVisible();
  await openCustomer(page, "Kiran Works");
  for (const path of ["/reports", "/today", "/gst", "/settings/people", "/settings/import"]) {
    expect((await page.goto(path))!.status(), path).toBe(200);
    await expect(page, path).toHaveURL(new RegExp(`${path}$`));
  }
  await page.goto("/settings/me");
  await expect(page).toHaveURL(/\/admin\/me$/);

  const his = await (await browser.newContext()).newPage();
  await signInAs(his, "8000000002", "first-pass-1");
  await expect(his.getByRole("link", { name: "Meena" })).toBeVisible();
  await his.goto("/changes");
  const row = his.locator(".row").filter({ hasText: "Changed the shop's details" });
  await expect(row).toContainText("Asha (super admin)");
  await expect(his.locator(".row").filter({ hasText: "Kiran Works" })).toContainText("Asha (super admin)");
  await his.context().close();
});

test("a tab that still shows another shop cannot save into the open one", async ({ page, context }) => {
  await superAdmin(page);
  await newShop(page, "First Shop", "8000000003");
  await expect(page.getByText("The shop is ready")).toBeVisible();
  await newShop(page, "Second Shop", "8000000004");
  await expect(page.getByText("The shop is ready")).toBeVisible();
  const open = async (p: Page, name: string) => {
    await p.goto("/admin");
    await p.getByRole("button", { name: `Open ${name}` }).click();
    await expect(p.getByRole("banner").getByText(name)).toBeVisible();
  };
  await open(page, "First Shop");
  await page.goto("/settings/shop");
  await page.getByLabel("Address").fill("Address of the first shop");
  const other = await context.newPage();
  await open(other, "Second Shop");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Another shop is open now. Nothing was saved" })).toBeVisible();
  await other.goto("/settings/shop");
  await expect(other.getByLabel("Shop name")).toHaveValue("Second Shop");
  await expect(other.getByLabel("Address")).toHaveValue("");
  // Without the name of the shop, nothing is saved either
  const bare = await page.request.post("/api/do/makeDeviceCode", { headers: { origin: "http://localhost:3100" }, data: { label: "x" } });
  expect(bare.status()).toBe(409);
  // Coming back to the old tab opens the right shop
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByRole("banner").getByText("Second Shop")).toBeVisible();
});

test("the super admin's pages and saves are closed to owners, workers and strangers", async ({ page, browser }) => {
  const paths = ["/admin", "/admin/shops/new", "/admin/me", "/admin/shops/00000000-0000-4000-8000-000000000000"];
  const calls = { createShop: {}, saveOwner: {}, setShopActive: {}, openShop: {}, changeAdminPassword: {} };
  const closed = async (p: Page) => {
    for (const path of paths) {
      await p.goto(path);
      await expect(p, path).toHaveURL(/\/admin\/sign-in$/);
    }
    for (const [name, data] of Object.entries(calls))
      expect((await p.request.post(`/api/do/${name}`, { headers: { origin: "http://localhost:3100" }, data })).status(), name).toBe(401);
  };
  await closed(page);
  await owner(page, 16);
  await closed(page);
  await worker(page);
  await closed(page);

  // An owner's login does not work on the super admin's page
  const his = await (await browser.newContext()).newPage();
  await his.goto("/admin/sign-in");
  await his.getByLabel("Phone number").fill(phoneOf(16));
  await his.getByLabel("Password").fill("demo-1234");
  await his.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(his.getByRole("alert").filter({ hasText: "Wrong phone number or password" })).toBeVisible();
  await his.context().close();
});

test("on the counter laptop: signing in as super admin ends the worker's turn, and signing out leaves nothing open", async ({ page, browser }) => {
  await owner(page, 17);
  await worker(page);
  await superAdmin(page);
  await page.goto("/customers"); // no shop is open yet
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/me");
  await page.getByRole("button", { name: /Sign out/ }).click();
  await expect(page).toHaveURL(/\/admin\/sign-in$/);
  await page.goto("/customers");
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByRole("button", { name: "Suresh" })).toBeVisible(); // the laptop still belongs to its shop
  await expect(page.getByRole("button", { name: /super admin/ })).toHaveCount(0);

  // The owner's own things are as before
  const his = await another(browser, 17);
  await newBill(his);
  await add(his, "fevicol", 1);
  await expect(his.getByTestId("total")).not.toHaveText("₹0");
  await his.context().close();
});
