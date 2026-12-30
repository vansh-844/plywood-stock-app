import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { matches, newBill, openCustomer, openItem, owner, superAdmin } from "./help";

test("a sale on a phone: a cut size, a new customer and part credit", async ({ page }) => {
  await owner(page, 21);
  await newBill(page);
  await page.getByRole("combobox", { name: "Add an item" }).fill("18 bwp");
  await page.getByRole("option", { name: /BWP ply 18 mm/ }).tap();
  const box = page.getByRole("dialog", { name: "BWP ply 18 mm" });
  await box.getByRole("button", { name: "Other size" }).tap();
  await box.getByLabel("Length, ft").fill("4");
  await box.getByLabel("Width, ft").fill("2.5");
  await box.getByLabel("How many sheets").fill("4");
  await expect(box.getByLabel("Full sheets used")).toHaveAttribute("placeholder", "2"); // three pieces fit on one 8x4 sheet
  await expect(box).toContainText("4×2.5 ft, 40 sq ft");
  await box.getByRole("button", { name: "Add to bill" }).tap();
  await page.getByRole("button", { name: /Payment$/ }).tap();
  await expect(page.getByTestId("total")).toHaveText("₹5,192"); // 4,400 + 18%
  await page.getByRole("combobox", { name: "Customer" }).fill("Naveen Carpenter");
  await page.getByRole("option", { name: /Add Naveen/ }).tap();
  await page.getByRole("dialog").getByLabel("Phone number").fill("98100 00077");
  await page.getByRole("dialog").getByRole("button", { name: "Save customer" }).tap();
  await expect(page.getByText("Owes nothing. Limit ₹25,000, 30 days to pay")).toBeVisible();
  await page.getByRole("button", { name: "Cash" }).tap();
  await page.getByLabel("Cash received").fill("3000");
  await page.getByRole("button", { name: /Save bill/ }).tap();
  await expect(page.getByText("₹3,000 paid, ₹2,192 on credit")).toBeVisible();
  await openCustomer(page, "Naveen Carpenter");
  await expect(page.getByTestId("balance")).toHaveText("₹2,192");
  await openItem(page, "BWP ply 18 mm");
  await expect(page.getByText("48 sheets").first()).toBeVisible();
});

test("a return on a phone, then more cash than the bill gives change", async ({ page }) => {
  await owner(page, 22);
  await page.goto("/?q=sunita");
  await page.getByRole("link", { name: /Sunita/ }).tap();
  await page.getByRole("link", { name: "Return items" }).tap();
  await page.getByRole("button", { name: "One more Laminate 1 mm walnut" }).tap();
  await page.getByRole("button", { name: "Save return, ₹1,964" }).tap();
  await expect(page.getByRole("heading", { name: "Sale return CN/26-27/1 is saved" })).toBeVisible();
  await openCustomer(page, "Sunita Interiors");
  await expect(page.getByTestId("balance")).toHaveText("₹4,817");

  await page.goto("/returns");
  await page.getByRole("link", { name: /CN\/26-27\/1/ }).tap();
  await expect(page.getByRole("heading", { name: "Sale return CN/26-27/1" })).toBeVisible();

  await newBill(page);
  await page.getByRole("combobox", { name: "Add an item" }).fill("hinge");
  await matches(page).first().tap();
  await page.getByRole("button", { name: "Add to bill" }).tap();
  await page.getByRole("button", { name: /Payment$/ }).tap();
  await page.getByRole("button", { name: "Cash" }).tap();
  await page.getByLabel("Cash received").fill("100");
  await expect(page.getByText("Give back ₹47")).toBeVisible(); // 45 + 18% = 53
  await page.getByRole("button", { name: /Save bill/ }).tap();
  await expect(page.getByRole("status").getByText("Give back ₹47")).toBeVisible();
});

/** Every page opens without errors, fits a phone, and has no accessibility faults a machine can find. */
test("every page fits the phone and is accessible", async ({ page }) => {
  test.setTimeout(120_000);
  const faults: string[] = [];
  page.on("pageerror", (e) => faults.push(`${page.url()} ${e.message}`));
  const check = async (p: Page, path: string) => {
    const res = await p.goto(path);
    if (res?.status() !== 200) faults.push(`${path} status ${res?.status()}`);
    await expect(p.getByRole("heading", { level: 1 }).first()).toBeVisible();
    const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (over > 0) faults.push(`${path} is ${over}px too wide`);
    const { violations } = await new AxeBuilder({ page: p }).analyze();
    for (const v of violations) faults.push(`${path} ${v.id}: ${v.nodes.slice(0, 2).map((n) => n.html.slice(0, 160)).join(" | ")}`);
  };
  await check(page, "/sign-in");
  await owner(page, 23);
  const first = async (list: string, base: string) => {
    await page.goto(list);
    const links = await page.locator("main a").evaluateAll((a) => a.map((x) => x.getAttribute("href") ?? ""));
    return links.find((h) => new RegExp(`^${base}/[0-9a-f-]{36}$`).test(h))!;
  };
  const customer = await first("/customers", "/customers"), item = await first("/stock", "/stock"), bill = await first("/?q=sunita", "/bills"), purchase = await first("/purchases", "/purchases"), supplier = await first("/customers?show=suppliers", "/suppliers");
  // One return of each kind, to have their pages too
  await page.goto(`${bill}/return`);
  await page.getByRole("button", { name: /^One more/ }).first().tap();
  await page.getByRole("button", { name: /^Save return/ }).tap();
  await expect(page.getByRole("heading", { name: /is saved/ })).toBeVisible();
  await page.goto(`${purchase}/return`);
  await page.getByRole("button", { name: /^One more/ }).first().tap();
  await page.getByRole("button", { name: /^Save return/ }).tap();
  await expect(page.getByRole("heading", { name: /is saved/ })).toBeVisible();
  const saleReturn = await first("/returns", "/returns"), purchaseReturn = await first("/purchase-returns", "/purchase-returns");
  for (const path of ["/", "/?type=wholesale&day=2020-01-01", "/bills/new", bill, `${bill}/return`, "/returns", saleReturn, "/customers", "/customers?show=due", "/customers?show=suppliers", "/customers/new", customer, `${customer}/edit`, "/payments", "/payments?out=1", supplier, "/stock", "/stock/new", item, `${item}/edit`,
    "/purchases", "/purchases/new", purchase, `${purchase}/return`, "/purchase-returns", purchaseReturn,
    "/today", "/changes", "/gst", "/settings", "/settings/shop", "/settings/people", "/settings/me", "/settings/import"]) await check(page, path);

  await page.context().clearCookies();
  await check(page, "/admin/sign-in");
  await superAdmin(page);
  const shop = (await page.getByRole("link", { name: /^Manage/ }).first().getAttribute("href"))!;
  for (const path of ["/admin", "/admin/shops/new", shop, `${shop}?new=1`, "/admin/me"]) await check(page, path);
  await page.goto(shop);
  await page.getByRole("button", { name: "Work in this shop" }).tap();
  await expect(page.getByRole("link", { name: "All shops", exact: true })).toBeVisible();
  for (const path of ["/", "/today", "/settings"]) await check(page, path);
  expect(faults).toEqual([]);
});
