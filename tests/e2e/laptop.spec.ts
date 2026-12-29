import { expect, test } from "@playwright/test";
import { add, another, matches, openCustomer, openItem, owner, pickCustomer, worker } from "./help";

test("a sale with the keyboard, part paid, then the account and stock are right", async ({ page }) => {
  await owner(page, 1);
  await add(page, "18 bwp 8x4", 6);
  await add(page, "kabza", 12); // hinge, the way people say it
  await expect(page.getByTestId("total")).toHaveText("₹25,559"); // 21,120 + 540, 18% GST
  await pickCustomer(page, "ramesh con");
  await page.getByRole("button", { name: "UPI" }).click();
  await page.keyboard.type("10000");
  await expect(page.getByText("₹15,559 goes on credit. Ramesh Contractor will owe ₹29,136")).toBeVisible();
  await page.keyboard.press("Control+Enter");
  await expect(page.getByRole("heading", { name: "Bill 26-27/4 is saved" })).toBeVisible();
  await expect(page.getByText("₹10,000 paid, ₹15,559 on credit")).toBeVisible();

  const pdf = page.waitForRequest(/\/api\/files\/bill\//);
  await page.getByRole("button", { name: "Print" }).click();
  expect((await (await pdf).response())!.headers()["content-type"]).toBe("application/pdf");

  await page.getByRole("button", { name: "Next bill" }).click();
  await expect(page.getByRole("combobox", { name: "Add an item" })).toBeFocused();
  await openCustomer(page, "Ramesh Contractor");
  await expect(page.getByTestId("balance")).toHaveText("₹29,136");
  await openItem(page, "BWP ply 18 mm");
  await expect(page.getByText("44 sheets").first()).toBeVisible();
});

test("a worker over the limit asks the owner, who allows it from another screen", async ({ page, browser }) => {
  await owner(page, 2);
  await worker(page);
  await expect(page.getByRole("link", { name: "Today" })).toHaveCount(0);
  await add(page, "mortise", 1);
  await page.getByRole("textbox", { name: "Discount on Mortise lock set" }).fill("10");
  await page.getByRole("button", { name: /Discount on Mortise lock set is in rupees/ }).click();
  await page.getByRole("button", { name: "Cash" }).click();
  await page.getByRole("button", { name: /Save bill/ }).click();
  const box = page.getByRole("dialog", { name: "This needs the owner's OK" });
  await expect(box).toContainText("The discount is 10%. Suresh's limit is 5%.");
  await box.getByLabel("Owner's PIN").fill("1111");
  await box.getByRole("button", { name: /Save with/ }).click();
  await expect(box.getByRole("alert")).toHaveText("That is not the owner's PIN");
  await box.getByRole("button", { name: /ask the owner/ }).click();
  await expect(page.getByRole("heading", { name: "Sent to the owner" })).toBeVisible();

  const boss = await another(browser, 2);
  await boss.goto("/today");
  await expect(boss.getByRole("heading", { name: "Suresh wants to give a walk-in 10% off" })).toBeVisible();
  await boss.getByRole("button", { name: "Allow" }).click();
  await expect(boss.getByRole("button", { name: "Allow" })).toHaveCount(0);

  await page.goto("/");
  await expect(page.getByText("Owner said yes")).toBeVisible();
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await page.getByRole("button", { name: /Save bill/ }).click();
  await expect(page.getByRole("heading", { name: /is saved/ })).toBeVisible();
  await page.getByRole("link", { name: "Open this bill" }).click();
  await expect(page.getByText(/OK given by Malik ji/)).toBeVisible();
  await boss.context().close();
});

test("selling more than the stock warns the owner", async ({ page }) => {
  await owner(page, 3);
  await add(page, "mr 6 mm", 5);
  await expect(page.getByText("Only 3 sheets in stock").filter({ visible: true })).toBeVisible();
  await page.getByRole("button", { name: "Cash" }).click();
  await page.getByRole("button", { name: /Save bill/ }).click();
  await expect(page.getByRole("dialog")).toContainText("This bill needs 5");
  await page.getByRole("button", { name: "Save anyway" }).click();
  await expect(page.getByRole("heading", { name: /is saved/ })).toBeVisible();
  await openItem(page, "MR ply 6 mm");
  await expect(page.getByText("-2 sheets").first()).toBeVisible();
});

test("a bill is not saved twice when the answer gets lost", async ({ page }) => {
  await owner(page, 4);
  await add(page, "fevicol", 1);
  await page.getByRole("button", { name: "Cash" }).click();
  let lost = 0;
  await page.route("**/api/do/saveBill", async (route) => {
    if (lost++) return route.continue();
    await route.fetch(); // the shop's server gets it, the screen never hears back
    await route.abort();
  });
  await page.getByRole("button", { name: /Save bill/ }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Not saved yet. Check the internet" })).toBeVisible();
  await page.reload(); // the bill is still on the screen
  await expect(page.getByLabel("Count of Fevicol SH 5 kg")).toHaveValue("1");
  await page.getByRole("button", { name: /Save bill/ }).click();
  await expect(page.getByRole("heading", { name: "Bill 26-27/4 is saved" })).toBeVisible();
  await page.goto("/bills");
  await expect(page.getByRole("main").getByRole("link", { name: /26-27\// })).toHaveCount(4);
});

test("hold a bill, serve someone else, open it again, and copy an old one", async ({ page }) => {
  await owner(page, 5);
  await add(page, "blockboard", 2);
  await pickCustomer(page, "sunita");
  await page.getByRole("button", { name: "Hold this bill" }).click();
  await expect(page.getByText("Bill held")).toBeVisible();
  await add(page, "nails", 1.5);
  await page.getByRole("button", { name: "Open", exact: true }).click(); // holds the nails by itself
  await expect(page.getByLabel("Count of Blockboard 19 mm")).toHaveValue("2");
  await expect(page.getByText("Sunita Interiors").first()).toBeVisible();
  await expect(page.getByText(/Walk-in, ₹/)).toBeVisible();
  await page.goto("/bills?q=26-27/1");
  await page.getByRole("main").getByRole("link", { name: /Imran/ }).click();
  await page.getByRole("link", { name: "Make a new bill like this" }).click();
  await expect(page.getByText("Copied from bill 26-27/1 at today's prices.")).toBeVisible();
  await expect(page.getByLabel("Count of MR ply 18 mm")).toHaveValue("4");
});

test("cancel a bill and keep the money on the account", async ({ page }) => {
  await owner(page, 6);
  await add(page, "mortise", 1);
  await pickCustomer(page, "gupta");
  await expect(page.getByLabel("Where do the goods go?")).toHaveValue("home");
  await expect(page.getByText("IGST", { exact: true })).toBeVisible(); // Haryana buyer, Delhi shop
  await page.getByRole("button", { name: "Bank" }).click();
  await page.getByRole("button", { name: /Save bill/ }).click();
  await page.getByRole("link", { name: "Open this bill" }).click();
  await page.getByRole("button", { name: "Cancel this bill" }).click();
  await page.getByRole("button", { name: "Keep it on their account" }).click();
  await page.getByRole("button", { name: "Wrong item" }).click();
  await page.getByRole("button", { name: "Cancel the bill" }).click();
  await expect(page.getByText(/Cancelled by Malik ji/)).toBeVisible();
  await openCustomer(page, "Gupta Builders");
  await expect(page.getByText("The shop owes them")).toBeVisible();
  await expect(page.getByTestId("balance")).toHaveText("₹1,711");
});

test("many payments at once: one wrong line saves nothing, then all are saved", async ({ page }) => {
  await owner(page, 7);
  await page.goto("/payments");
  const line = (n: number) => page.getByRole("group", { name: `Payment ${n}`, exact: true });
  const fill = async (n: number, who: string, keys: string, note: string) => {
    await line(n).getByRole("combobox", { name: "From" }).fill(who);
    await expect(matches(page).first()).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(line(n).getByLabel("Amount")).toBeFocused();
    await page.keyboard.type(keys);
    await page.keyboard.press("Enter");
    await page.keyboard.type(note);
    await page.keyboard.press("Enter");
  };
  await fill(1, "imran", "5000u", "For November");
  await fill(2, "sunita", "2000q", "000123");
  await expect(line(1).getByLabel("Method")).toHaveValue("upi");
  await line(3).getByRole("combobox", { name: "From" }).fill("ramesh");
  await page.keyboard.press("Escape");
  await line(3).getByLabel("Amount").fill("700");
  await page.getByRole("button", { name: /Save 3 payments/ }).click();
  await expect(line(3)).toContainText("Choose the name from the list");
  await expect(page.getByText("Nothing is saved yet")).toBeVisible();
  await expect(page.getByText("₹5,000 in all")).toBeVisible(); // only the one from the demo data
  await line(3).getByRole("combobox", { name: "From" }).fill("ramesh con");
  await page.keyboard.press("Enter");
  await expect(line(3)).toContainText("Owes ₹13,577, then ₹12,877");
  await page.getByRole("button", { name: "Save 3 payments, ₹7,700" }).click();
  await expect(page.getByText("3 payments saved, ₹7,700.")).toBeVisible();
  await expect(page.getByText("₹12,700 in all")).toBeVisible();

  // The cheque bounces
  const cheque = page.getByLabel("Saved payments").locator(".row", { hasText: "000123" });
  await cheque.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Cheque bounced" }).click();
  await page.getByRole("button", { name: "Cancel the payment" }).click();
  await expect(cheque).toContainText("Cancelled. Cheque bounced");
  await openCustomer(page, "Sunita Interiors");
  await expect(page.getByTestId("balance")).toHaveText("₹6,781");
});

test("money paid out to a new supplier, then the drawer and closing the day", async ({ page }) => {
  await owner(page, 8);
  await page.route("**/api/do/saveSupplier", async (r) => { await new Promise((d) => setTimeout(d, 700)); await r.continue(); }); // slow internet
  await page.goto("/payments?out=1");
  await page.getByRole("combobox", { name: "To" }).fill("Tempo driver");
  await page.getByRole("option", { name: /Add Tempo driver/ }).click();
  await page.getByRole("button", { name: /supplier or someone else/ }).click();
  await page.getByRole("button", { name: "Save supplier" }).click();
  // The keyboard waits in the amount box once the supplier is saved
  const amount = page.getByRole("group", { name: "Payment 1" }).getByLabel("Amount");
  await expect(amount).toBeFocused();
  await amount.fill("800");
  await page.getByRole("button", { name: "Save payment, ₹800" }).click();
  await expect(page.getByText("1 payment saved, ₹800.")).toBeVisible();
  await page.goto("/today");
  await expect(page.getByTestId("drawer")).toHaveText("₹4,743"); // 543 sale + 5,000 dues - 800
  await page.getByRole("button", { name: "Close the day" }).click();
  await page.getByLabel("Cash in the drawer at the start").fill("2000");
  await page.getByLabel("Cash you counted").fill("6700");
  await expect(page.getByText("₹43 less than expected")).toBeVisible();
  await page.getByLabel(/Left in the drawer/).fill("1500");
  await page.getByRole("dialog").getByRole("button", { name: "Close the day" }).click();
  await expect(page.getByRole("heading", { name: "Day closed by Malik ji" })).toBeVisible();
  await expect(page.getByText(/₹1,500 left in the drawer/)).toBeVisible();
});

test("a new item, goods in, cost hidden from workers, and a corrected count", async ({ page }) => {
  await owner(page, 9);
  await page.goto("/stock/new");
  await page.getByLabel("Name").fill("Teak door 35 mm");
  await page.getByLabel("Counted as").selectOption("door");
  await page.getByLabel("Price per sq ft").fill("210");
  await page.getByLabel("HSN code").fill("4418");
  await page.getByRole("button", { name: "+ 84×36" }).click();
  await page.getByLabel("In stock now").fill("4");
  await page.getByRole("button", { name: "Save item" }).click();
  await expect(page.getByRole("heading", { name: "Teak door 35 mm" })).toBeVisible();

  await page.goto("/stock/goods-in/new");
  await page.getByRole("combobox", { name: "Supplier" }).fill("yamuna");
  await page.getByRole("option", { name: /Yamuna/ }).click();
  await page.getByLabel("Their bill number").fill("YT-881");
  await page.getByRole("combobox", { name: "Add what came in" }).fill("teak");
  await page.keyboard.press("Enter");
  await page.keyboard.type("6");
  await page.getByLabel("Cost per door").fill("3100");
  await page.getByRole("button", { name: "Add to stock" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Bill YT-881 from Yamuna Timber Traders is already entered" })).toBeVisible();
  await page.getByLabel("Their bill number").fill("YT-900");
  await page.getByRole("button", { name: /Add to stock|Save it anyway/ }).click();
  await expect(page.getByRole("heading", { name: "From Yamuna Timber Traders" })).toBeVisible();

  await worker(page);
  await openItem(page, "Teak door 35 mm");
  await expect(page.getByText("10 doors").first()).toBeVisible();
  await expect(page.getByText(/Last cost|3,100/)).toHaveCount(0);
  await page.getByRole("button", { name: "Correct" }).click();
  await page.getByLabel("How many are really there?").fill("9");
  await page.getByRole("button", { name: "Broken" }).click();
  await page.getByRole("button", { name: "Set to 9 doors" }).click();
  await expect(page.getByText("Count corrected")).toBeVisible();
});

test("upload a sheet: mistakes are listed by row, a right sheet is saved", async ({ page }) => {
  await owner(page, 10);
  await page.goto("/settings/import");
  const sheet = (price: string) => `Name\tSold by\tSize\tPrice\tGST %\tStock\nPine board 19 mm\tsq ft\t8x4 ft\t88\t18\t20\nPine board 19 mm\tsq ft\t6x4 ft\t88\t18\t7\nTower bolt\tpiece\t\t${price}\t18\t60`;
  await page.getByLabel("Paste the rows").fill(sheet("abc"));
  await page.getByRole("button", { name: "Check the sheet" }).click();
  await expect(page.getByText("Row 4: Check the price")).toBeVisible();
  await page.getByLabel("Paste the rows").fill(sheet("32.50"));
  await page.getByRole("button", { name: "Check the sheet" }).click();
  await page.getByRole("button", { name: "Save 2 items, 3 sizes" }).click();
  await expect(page.getByText("Saved 2 items, 3 sizes.")).toBeVisible();
  await openItem(page, "Pine board 19 mm");
  await expect(page.getByText("7 sheets").first()).toBeVisible();
});

test("a lost phone: added with a code, then removed", async ({ page, browser }) => {
  await owner(page, 11);
  await page.goto("/settings/people");
  await page.getByLabel("Add a phone or laptop").fill("Suresh's phone");
  await page.getByRole("button", { name: "Get a code" }).click();
  const code = (await page.locator(".tracking-widest").textContent())!;
  const other = await (await browser.newContext()).newPage();
  await other.goto("/customers"); // not signed in
  await expect(other).toHaveURL(/sign-in/);
  await other.getByLabel("Code").fill(code.toLowerCase());
  await other.getByRole("button", { name: "Add", exact: true }).click();
  await other.getByRole("button", { name: "Suresh" }).click();
  for (const k of "1234") await other.getByRole("button", { name: k, exact: true }).click();
  await other.getByRole("button", { name: "Open" }).click();
  await expect(other.getByRole("heading", { name: "New bill" })).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  page.on("dialog", (d) => d.accept());
  await page.locator(".row", { hasText: "Suresh's phone" }).getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("Suresh's phone")).toHaveCount(0);
  await other.goto("/customers");
  await expect(other.getByLabel("Code")).toBeVisible();
  await other.context().close();
});

test("owner pages and files are closed to workers and to other shops", async ({ page, browser }) => {
  await owner(page, 12);
  await page.goto("/bills");
  const bill = (await page.getByRole("main").getByRole("link", { name: /Imran/ }).getAttribute("href"))!;
  const month = new Date().toISOString().slice(0, 7);
  const gst = await page.request.get(`/api/files/gst/${month}`);
  expect(gst.status()).toBe(200);
  expect((await gst.body()).subarray(0, 2).toString()).toBe("PK"); // an Excel file

  const stranger = await another(browser, 13);
  expect((await stranger.goto(bill))!.status()).toBe(404);
  expect((await stranger.request.get(`/api/files/bill/${bill.split("/").pop()}`)).status()).toBe(404);
  await stranger.context().close();

  await worker(page);
  for (const path of ["/today", "/gst", "/changes", "/settings/people", "/settings/shop", "/stock/new"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/3100\/$/);
  }
  expect((await page.request.get(`/api/files/gst/${month}`, { maxRedirects: 0 })).status()).toBe(307);
  await page.goto("/payments?out=1");
  await expect(page.getByRole("link", { name: "Money paid out" })).toHaveCount(0);
  const post = (origin: string) => page.request.post("/api/do/holdBill", { headers: { origin }, data: { label: "x", total: 1, draft: {} } });
  expect((await post("https://evil.example")).status()).toBe(403);
  const own = await post("http://localhost:3100");
  expect(own.status()).toBe(200);
});

test("owner adds a worker with limits and changes the shop's details", async ({ page }) => {
  await owner(page, 14);
  await page.goto("/settings/people");
  await page.getByRole("button", { name: "Add a worker" }).click();
  await page.getByLabel("Name").fill("Raju");
  await page.getByLabel("PIN, 4 to 6 digits").fill("2468");
  await page.getByLabel(/Discount they can give/).fill("2.5");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Discount up to 2.5%")).toBeVisible();
  await page.goto("/settings/shop");
  await page.getByLabel("GST number").fill("07AAPFU0939F1ZY");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Check the GST number" })).toBeVisible();
  await page.getByLabel("GST number").fill("07AAPFU0939F1ZX");
  await page.getByLabel(/Letters before/).fill("a");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved. New bills use this.")).toBeVisible();
  await worker(page, "Raju", "2468");
  await add(page, "fevicol", 1);
  await page.getByRole("button", { name: "Cash" }).click();
  await page.getByRole("button", { name: /Save bill/ }).click();
  await expect(page.getByRole("heading", { name: "Bill A/26-27/4 is saved" })).toBeVisible();
});

test("a customer over the days limit or the credit limit gets no bill", async ({ page }) => {
  await owner(page, 15);
  await page.goto("/settings/shop");
  await page.getByLabel("Days limit for dues").fill("45");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved. New bills use this.")).toBeVisible();

  await page.goto("/");
  await add(page, "mortise", 1);
  await pickCustomer(page, "ramesh con"); // dues from 75 days ago
  await expect(page.getByText("Ramesh Contractor has a payment due for 75 days. The most allowed is 45 days.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Bill blocked" })).toBeDisabled();
  await page.getByRole("link", { name: "Take payment" }).click();
  await page.getByLabel("Amount").first().fill("13577");
  await page.getByRole("button", { name: "Save payment, ₹13,577" }).click();
  await expect(page.getByText("1 payment saved, ₹13,577.")).toBeVisible();
  await page.goto("/"); // the bill is still there
  await page.getByRole("button", { name: "Cash" }).click();
  await expect(page.getByRole("button", { name: /Save bill, ₹1,711/ })).toBeEnabled();

  // Within the limit today, but not with this bill on credit
  await page.getByRole("button", { name: "Change", exact: true }).click();
  await pickCustomer(page, "ramesh kumar");
  await page.getByLabel("Count of Mortise lock set").fill("7");
  await page.getByRole("button", { name: "Change how they pay" }).click();
  await page.getByRole("button", { name: "Nothing now, all on credit" }).click();
  await expect(page.getByText("Ramesh Kumar would owe ₹11,977. The credit limit is ₹10,000. Take ₹1,977 more now.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Bill blocked" })).toBeDisabled();
  await page.getByRole("button", { name: "Nothing now, all on credit" }).click();
  await page.getByRole("button", { name: "Cash" }).click();
  await page.keyboard.type("1977");
  await page.getByRole("button", { name: /Save bill/ }).click();
  await expect(page.getByText("₹1,977 paid, ₹10,000 on credit")).toBeVisible();
});
