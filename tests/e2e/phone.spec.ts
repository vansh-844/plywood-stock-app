import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { matches, newBill, openCustomer, openItem, owner, payBy, superAdmin, walkIn } from "./help";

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
  await expect(page.getByRole("button", { name: "Save bill, ₹5,192" })).toBeVisible(); // 4,400 + 18%
  await page.getByRole("combobox", { name: "Customer" }).fill("Naveen Carpenter");
  await page.getByRole("option", { name: /Add Naveen/ }).tap();
  await page.getByRole("dialog").getByLabel("Phone number").fill("98100 00077");
  await page.getByRole("dialog").getByRole("button", { name: "Save customer" }).tap();
  await expect(page.getByText("Owes nothing. Limit ₹25,000, 30 days to pay")).toBeVisible();
  await payBy(page, "Cash", "3000");
  await page.getByRole("button", { name: "Done" }).tap();
  await expect(page.getByText("Cash ₹3,000, rest on credit")).toBeVisible();
  await page.getByRole("button", { name: /Save bill/ }).tap();
  await expect(page.getByText("₹3,000 paid, ₹2,192 on credit")).toBeVisible();
  await openCustomer(page, "Naveen Carpenter");
  await expect(page.getByTestId("balance")).toHaveText("₹2,192");
  await openItem(page, "BWP ply 18 mm");
  await expect(page.getByText("48 sheets").first()).toBeVisible();
});

test("a return on a phone, then more cash than the bill gives change", async ({ page }) => {
  await owner(page, 22);
  await page.goto("/sales?q=sunita");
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
  await walkIn(page);
  await payBy(page, "Cash", "100");
  await expect(page.getByRole("dialog").getByText("Give back ₹47")).toBeVisible(); // 45 + 18% = 53
  await page.getByRole("button", { name: "Done" }).tap();
  await page.getByRole("button", { name: /Save bill/ }).tap();
  await expect(page.getByRole("status").getByText("Give back ₹47")).toBeVisible();
});

test("on a phone: freight on a bill, then the party pays a supplier and their balance is changed", async ({ page }) => {
  await owner(page, 32);
  const fits = async (what: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${what} is too wide`).toBeLessThanOrEqual(0);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${what} ${v.id}: ${v.nodes[0].html.slice(0, 160)}`)).toEqual([]);
  };
  await newBill(page, "Wholesale");
  await page.getByRole("combobox", { name: "Add an item" }).fill("hinge");
  await matches(page).first().tap();
  await page.getByRole("button", { name: "Add to bill" }).tap();
  await page.getByRole("button", { name: "Freight and charges" }).tap();
  await page.getByLabel("Freight").fill("47");
  await page.getByLabel("Other charge").fill("20");
  await expect(page.getByRole("button", { name: "Save bill, ₹120" })).toBeVisible(); // 53 + 67
  await fits("a bill with freight");
  await page.getByRole("combobox", { name: "Party" }).fill("ramesh con");
  await page.getByRole("option", { name: /Ramesh Contractor/ }).tap();
  await page.getByRole("button", { name: /Save bill/ }).tap();
  await expect(page.getByText("Write what the other charge is for")).toBeVisible();
  await page.getByLabel("What for").fill("Loading");
  await page.getByRole("button", { name: "Save bill, ₹120" }).tap();
  await page.getByRole("link", { name: "Open this bill" }).tap();
  await expect(page.getByRole("region", { name: "Balance printed on the bill" })).toContainText("₹13,697"); // 13,577 + 120
  await fits("a saved bill with freight");

  await page.goto("/payments?direct=1");
  await page.getByRole("combobox", { name: "Party who paid" }).fill("ramesh con");
  await page.getByRole("option", { name: /Ramesh Contractor/ }).tap();
  await page.getByRole("combobox", { name: "Supplier who got it" }).fill("yamuna");
  await page.getByRole("option", { name: /Yamuna/ }).tap();
  await page.getByLabel("Amount").fill("697");
  await page.getByRole("button", { name: "Save, ₹697" }).tap();
  await expect(page.getByRole("status")).toContainText("Ramesh Contractor paid ₹697 to Yamuna Timber Traders");
  await fits("a saved direct payment");

  await openCustomer(page, "Ramesh Contractor");
  await expect(page.getByTestId("balance")).toHaveText("₹13,000");
  await page.getByRole("button", { name: "Change the balance" }).tap();
  await page.getByRole("button", { name: "They owe more" }).tap();
  await page.getByLabel("By how much").fill("50");
  await page.getByRole("button", { name: "Freight" }).tap();
  await expect(page.getByRole("dialog")).toContainText("After this: They owe ₹13,050");
  await fits("changing a balance");
  await page.getByRole("button", { name: "Save the change" }).tap();
  await expect(page.getByTestId("balance")).toHaveText("₹13,050");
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
    // The grey page fades in. Half faded, its text has too little contrast
    await p.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSAnimation && a.animationName === "bones-in" && a.playState !== "finished"));
    const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (over > 0) faults.push(`${path} is ${over}px too wide`);
    const { violations } = await new AxeBuilder({ page: p }).analyze();
    for (const v of violations) faults.push(`${path} ${v.id}: ${v.nodes.slice(0, 2).map((n) => n.html.slice(0, 160)).join(" | ")}`);
  };
  await check(page, "/sign-in");
  await owner(page, 23);
  const first = async (list: string, base: string) => {
    await page.goto(list);
    let link: string | undefined; // the rows can come a moment after the page
    await expect(async () => {
      const links = await page.locator("main a").evaluateAll((a) => a.map((x) => x.getAttribute("href") ?? ""));
      expect(link = links.find((h) => new RegExp(`^${base}/[0-9a-f-]{36}$`).test(h)), list).toBeTruthy();
    }).toPass({ timeout: 7_000 });
    return link!;
  };
  const customer = await first("/customers", "/customers"), item = await first("/stock", "/stock"), bill = await first("/sales?q=sunita", "/bills"), purchase = await first("/purchases", "/purchases"), supplier = await first("/customers?show=suppliers", "/suppliers");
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
  for (const path of ["/reports", "/reports?by=day&from=2020-01-01&to=2020-02-01", "/sales", "/sales?type=wholesale&day=2020-01-01", "/bills/new", bill, `${bill}/return`, "/returns", saleReturn, "/customers", "/customers?show=due", "/customers?show=suppliers", "/customers/new", customer, `${customer}/edit`, "/payments", "/payments?out=1", "/payments?direct=1", `/payments?direct=1&customer=${customer.split("/").pop()}&supplier=${supplier.split("/").pop()}`, supplier, "/stock", "/stock/new", item, `${item}/edit`,
    "/purchases", "/purchases/new", purchase, `${purchase}/return`, "/purchase-returns", purchaseReturn,
    "/today", "/today/close", "/changes", "/gst", "/settings", "/settings/shop", "/settings/people", "/settings/me", "/settings/import"]) await check(page, path);

  await page.context().clearCookies();
  await check(page, "/admin/sign-in");
  await superAdmin(page);
  const shop = (await page.getByRole("link", { name: /^Manage/ }).first().getAttribute("href"))!;
  for (const path of ["/admin", "/admin/shops/new", shop, `${shop}?new=1`, "/admin/me"]) await check(page, path);
  await page.goto(shop);
  await page.getByRole("button", { name: "Work in this shop" }).tap();
  await expect(page.getByRole("link", { name: "All shops", exact: true })).toBeVisible();
  for (const path of ["/reports", "/today", "/settings"]) await check(page, path);
  expect(faults).toEqual([]);
});
