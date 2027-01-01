import { expect, test } from "@playwright/test";
import { add, another, matches, newBill, openCustomer, openItem, owner, payBy, pickCustomer, tickAll, walkIn, worker } from "./help";

test("a sale with the keyboard, part paid, then the account and stock are right", async ({ page }) => {
  await owner(page, 1);
  await page.goto("/sales");
  await page.getByRole("main").getByRole("link", { name: "New bill" }).click();
  await page.getByRole("button", { name: /^Wholesale/ }).click();
  await add(page, "18 bwp 8x4", 6);
  await add(page, "kabza", 12); // hinge, the way people say it
  await expect(page.getByTestId("total")).toHaveText("₹25,559"); // 21,120 + 540, 18% GST
  await expect(page.getByText("50 sheets in stock").filter({ visible: true })).toBeVisible();
  await pickCustomer(page, "ramesh con");
  await expect(page.getByText("On credit", { exact: true })).toBeVisible(); // chosen already
  await expect(page.getByText("Will owe ₹39,136 after this bill")).toBeVisible();
  await payBy(page, "UPI");
  await expect(page.getByLabel("UPI received")).toBeFocused();
  await page.keyboard.type("10000");
  await expect(page.getByText("₹15,559 goes on credit. Ramesh Contractor will owe ₹29,136")).toBeVisible();
  await page.keyboard.press("Control+Enter");
  await expect(page.getByRole("heading", { name: "Bill 26-27/4 is saved" })).toBeVisible();
  await expect(page.getByText("₹10,000 paid, ₹15,559 on credit")).toBeVisible();

  for (const [button, address] of [["Print with rate", /\/api\/files\/bill\/[0-9a-f-]+$/], ["Print without rate", /\/api\/files\/bill\/[0-9a-f-]+\?rate=no$/]] as const) {
    const pdf = page.waitForRequest(address);
    await page.getByRole("button", { name: button }).click();
    expect((await (await pdf).response())!.headers()["content-type"]).toBe("application/pdf");
  }

  await page.getByRole("button", { name: "New bill" }).click();
  await page.getByRole("button", { name: /^Retail/ }).click();
  await expect(page.getByRole("combobox", { name: "Customer" })).toBeFocused();
  await openCustomer(page, "Ramesh Contractor");
  await expect(page.getByTestId("balance")).toHaveText("₹29,136");
  await openItem(page, "BWP ply 18 mm");
  await expect(page.getByText("44 sheets").first()).toBeVisible();
});

test("a worker over the limit asks the owner, who allows it from another screen", async ({ page, browser }) => {
  await owner(page, 2);
  await worker(page);
  await expect(page.getByRole("link", { name: "Reports" })).toHaveCount(0);
  await newBill(page);
  await add(page, "mortise", 1);
  await page.getByRole("textbox", { name: "Price of Mortise lock set" }).fill("1305");
  await walkIn(page);
  await page.getByRole("button", { name: /Save bill/ }).click();
  const box = page.getByRole("dialog", { name: "This needs the owner's OK" });
  await expect(box).toContainText("The price is 10% below normal. Suresh's limit is 5%.");
  await box.getByLabel("Owner's PIN").fill("1111");
  await box.getByRole("button", { name: /Save with/ }).click();
  await expect(box.getByRole("alert")).toHaveText("That is not the owner's PIN");
  await box.getByRole("button", { name: /ask the owner/ }).click();
  await expect(page.getByRole("heading", { name: "Sent to the owner" })).toBeVisible();

  const boss = await another(browser, 2);
  await boss.goto("/today");
  await expect(boss.getByRole("heading", { name: "Suresh wants to sell to a walk-in 10% below the normal price" })).toBeVisible();
  await boss.getByRole("button", { name: "Allow" }).click();
  await expect(boss.getByRole("button", { name: "Allow" })).toHaveCount(0);

  await page.goto("/sales");
  await page.getByRole("link", { name: /Owner said yes/ }).click();
  await page.getByRole("button", { name: /Save bill/ }).click();
  await expect(page.getByRole("heading", { name: /is saved/ })).toBeVisible();
  await page.getByRole("link", { name: "Open this bill" }).click();
  await expect(page.getByText(/OK given by Malik ji/)).toBeVisible();
  await boss.context().close();
});

test("selling more than the stock warns the owner", async ({ page }) => {
  await owner(page, 3);
  await newBill(page);
  await add(page, "mr 6 mm", 5);
  await expect(page.getByText("Only 3 sheets in stock").filter({ visible: true })).toBeVisible();
  await walkIn(page);
  await page.getByRole("button", { name: /Save bill/ }).click();
  await expect(page.getByRole("dialog")).toContainText("This bill needs 5");
  await page.getByRole("button", { name: "Save anyway" }).click();
  await expect(page.getByRole("heading", { name: /is saved/ })).toBeVisible();
  await openItem(page, "MR ply 6 mm");
  await expect(page.getByText("-2 sheets").first()).toBeVisible();
});

test("a bill is not saved twice when the answer gets lost", async ({ page }) => {
  await owner(page, 4);
  await newBill(page);
  await add(page, "fevicol", 1);
  await walkIn(page);
  let lost = 0;
  await page.route("**/api/do/saveBill", async (route) => {
    if (lost++) return route.continue();
    await route.fetch(); // the shop's server gets it, the screen never hears back
    await route.abort();
  });
  await page.getByRole("button", { name: /Save bill/ }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Not saved yet. Check the internet" })).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Back" }).click(); // leaving now would be risky, and it says so
  await expect(page.getByRole("dialog")).toContainText("the bill may be saved already");
  await page.getByRole("button", { name: "Stay on the bill" }).click();
  await expect(page.getByLabel("Count of Fevicol SH 5 kg")).toHaveValue("1");
  await page.getByRole("button", { name: /Save bill/ }).click();
  await expect(page.getByRole("heading", { name: "Bill 26-27/4 is saved" })).toBeVisible();
  await page.goto("/bills"); // the old address still works
  await expect(page.getByTestId("sales")).toContainText("2 bills, ₹1,865");
  await page.goto("/sales?q=26-27/");
  await expect(page.getByRole("main").getByRole("link", { name: /26-27\// })).toHaveCount(4);
});

test("hold a bill, serve someone else, open it again, and copy an old one", async ({ page }) => {
  await owner(page, 5);
  await newBill(page, "Wholesale");
  await add(page, "blockboard", 2);
  await pickCustomer(page, "sunita");
  await page.getByRole("button", { name: "Hold this bill" }).click();
  await expect(page.getByText("Bill held")).toBeVisible();
  await page.getByRole("button", { name: /^Retail/ }).click();
  await add(page, "nails", 1.5);
  await page.getByText("Held bills, 1").click();
  await page.getByRole("button", { name: "Open", exact: true }).click(); // holds the nails by itself
  await expect(page.getByLabel("Count of Blockboard 19 mm")).toHaveValue("2");
  await expect(page.getByText("Sunita Interiors").first()).toBeVisible();
  await page.getByText("Held bills, 1").click();
  await expect(page.getByText(/Walk-in, ₹/)).toBeVisible();
  await page.goto("/sales?q=26-27/1");
  await page.getByRole("main").getByRole("link", { name: /Imran/ }).click();
  await page.getByRole("link", { name: "Make a new bill like this" }).click();
  await expect(page.getByText("Copied from bill 26-27/1 at today's prices.")).toBeVisible();
  await expect(page.getByLabel("Count of MR ply 18 mm")).toHaveValue("4");
});

test("cancel a bill and keep the money on the account", async ({ page }) => {
  await owner(page, 6);
  await newBill(page, "Wholesale");
  await add(page, "mortise", 1);
  await pickCustomer(page, "gupta");
  await expect(page.getByLabel("Where do the goods go?")).toHaveValue("home");
  await expect(page.getByText(/, IGST ₹/)).toBeVisible(); // Haryana buyer, Delhi shop
  await payBy(page, "Bank");
  await page.getByRole("button", { name: "Done" }).click();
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
  await expect(page.getByRole("row", { name: /Tempo driver/ })).toContainText("₹800");
  await page.getByRole("link", { name: "Close the day" }).click();
  const close = page.getByRole("button", { name: "Close the day" });
  await page.getByLabel("Cash in the drawer at the start").fill("2000");
  await page.getByLabel("Cash you counted").fill("6700");
  await expect(page.getByTestId("should")).toHaveText("₹6,743");
  await expect(page.getByText("₹43 less than expected")).toBeVisible();
  await page.getByLabel("Note").fill("Tea");
  await close.click();
  await expect(page.getByText("Check all the cash entries first")).toBeVisible(); // the cash has to be ticked
  await tickAll(page);
  // Something paid by UPI, written on this page, that the bank does not show yet
  await page.getByRole("button", { name: "Add entry" }).click();
  const entry = page.getByRole("dialog", { name: "Add entry" });
  await entry.getByRole("button", { name: "Tea" }).click();
  await entry.getByRole("button", { name: "UPI" }).click();
  await entry.getByLabel("Amount").fill("60");
  await entry.getByRole("button", { name: "Save, ₹60" }).click();
  await expect(page.getByText("Tea, ₹60 saved")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /for tomorrow/ })).toBeVisible();
  await close.click();
  await expect(page.getByText("Check what is left, or leave it for tomorrow")).toBeVisible();
  await page.getByRole("checkbox", { name: /for tomorrow/ }).check();
  await close.click();
  await expect(page.getByRole("heading", { name: "Day closed by Malik ji" })).toBeVisible();
  await expect(page.getByText("Tomorrow opens with ₹6,700 in the drawer.")).toBeVisible();
  await expect(page.getByText(/not checked/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Add entry" })).toBeHidden();
  await expect(page.getByRole("checkbox", { name: /^Checked:/ }).first()).toBeDisabled();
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

  await page.goto("/purchases/new");
  await page.getByRole("combobox", { name: "Supplier" }).fill("yamuna");
  await page.getByRole("option", { name: /Yamuna/ }).click();
  await page.getByLabel("Their bill number").fill("YT-881");
  await page.getByRole("combobox", { name: "Add what came in" }).fill("teak");
  await page.keyboard.press("Enter");
  await page.keyboard.type("6");
  await page.getByLabel("Rate per door").fill("3100");
  await page.getByRole("button", { name: "Save purchase" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Bill YT-881 from Yamuna Timber Traders is already entered" })).toBeVisible();
  await page.getByLabel("Their bill number").fill("YT-900");
  await page.getByRole("button", { name: /Save purchase|Save it anyway/ }).click();
  await expect(page.getByRole("heading", { name: "Purchase P/26-27/2" })).toBeVisible();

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
  await expect(other.getByRole("heading", { name: "Sales", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await page.locator(".row", { hasText: "Suresh's phone" }).getByRole("button", { name: "Remove" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("Suresh's phone")).toHaveCount(0);
  await other.goto("/customers");
  await expect(other.getByLabel("Code")).toBeVisible();
  await other.context().close();
});

test("owner pages and files are closed to workers and to other shops", async ({ page, browser }) => {
  await owner(page, 12);
  await page.goto("/sales?q=imran");
  const bill = (await page.getByRole("main").getByRole("link", { name: /Imran/ }).getAttribute("href"))!;
  const month = new Date().toISOString().slice(0, 7);
  const gst = await page.request.get(`/api/files/gst/${month}`);
  expect(gst.status()).toBe(200);
  expect((await gst.body()).subarray(0, 2).toString()).toBe("PK"); // an Excel file

  const stranger = await another(browser, 13);
  await stranger.goto(bill); // the page starts before the bill is looked up, so it says so on screen instead of with a 404
  await expect(stranger.getByRole("heading", { name: "This page is not here" })).toBeVisible();
  expect(await stranger.content()).not.toMatch(/Imran|26-27\//);
  expect((await stranger.request.get(`/api/files/bill/${bill.split("/").pop()}`)).status()).toBe(404);
  await stranger.context().close();

  await worker(page);
  for (const path of ["/reports", "/today", "/gst", "/changes", "/settings/people", "/settings/shop", "/stock/new", "/purchase-returns"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/3100\/sales$/);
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
  await page.getByLabel(/below the normal price they can sell/).fill("2.5");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Prices down to 2.5% below normal")).toBeVisible();
  await page.goto("/settings/shop");
  await page.getByLabel("GST number").fill("07AAPFU0939F1ZY");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Check the GST number" })).toBeVisible();
  await page.getByLabel("GST number").fill("07AAPFU0939F1ZX");
  await page.getByLabel(/Letters before/).fill("a");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved. New bills use this.")).toBeVisible();
  await worker(page, "Raju", "2468");
  await newBill(page);
  await add(page, "fevicol", 1);
  await walkIn(page);
  await page.getByRole("button", { name: /Save bill/ }).click();
  await expect(page.getByRole("heading", { name: "Bill A/26-27/4 is saved" })).toBeVisible();
});

test("a party over the credit limit needs an override, asked for by link and allowed after signing in", async ({ page, browser }) => {
  await owner(page, 15);
  await worker(page);
  await newBill(page, "Wholesale");
  await add(page, "mortise", 7);
  await page.getByRole("button", { name: /Save bill/ }).click();
  await expect(page.getByText("Choose the party").first()).toBeVisible();
  await pickCustomer(page, "ramesh kumar");
  await expect(page.getByText("Ramesh Kumar would owe ₹11,977. The credit limit is ₹10,000. Take ₹1,977 more now.").first()).toBeVisible();
  await page.getByRole("button", { name: "Request override" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /ask the owner/ }).click();
  const link = new URL((await page.getByRole("link", { name: "Send on WhatsApp" }).getAttribute("href"))!);
  expect(link.origin + link.pathname).toBe("https://wa.me/919000000001");
  const text = link.searchParams.get("text")!, ok = text.match(/http:\S+$/)![0];
  expect(text).toContain("Suresh asks to bill Ramesh Kumar over the credit limit");

  await page.goto(ok); // the worker cannot answer it themselves
  await expect(page.getByText("Only the owner can open this")).toBeVisible();
  await expect(page.getByRole("button", { name: "Allow" })).toHaveCount(0);

  const boss = await (await browser.newContext()).newPage();
  await boss.goto(ok);
  await expect(boss).toHaveURL(/sign-in\?next=/);
  await boss.getByLabel("Phone number").fill("9000000015");
  await boss.getByLabel("Password").fill("demo-1234");
  await boss.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(boss.getByRole("heading", { name: "Override request" })).toBeVisible();
  await expect(boss.getByText("₹11,977").first()).toBeVisible();
  await boss.getByRole("button", { name: "Allow" }).click();
  await expect(boss.getByText("Allowed by Malik ji. Suresh can save the bill now")).toBeVisible();
  await boss.context().close();

  await page.goto("/sales");
  await page.getByRole("link", { name: /Owner said yes/ }).click();
  await page.getByRole("button", { name: "Save bill, ₹11,977" }).click();
  await expect(page.getByRole("heading", { name: /is saved/ })).toBeVisible();
});

test("a bill with its date, remarks, own GST and a new driver, changed later", async ({ page }) => {
  await owner(page, 25);
  await newBill(page);
  await add(page, "kabza", 10); // 450
  await page.getByRole("button", { name: "GST: By item" }).click();
  await page.getByRole("button", { name: "GST as an amount" }).click();
  await page.getByLabel("GST amount").fill("50");
  await expect(page.getByTestId("total")).toHaveText("₹500");
  await page.getByRole("button", { name: "GST as a percentage" }).click();
  await page.getByLabel("GST rate").fill("10");
  await expect(page.getByTestId("total")).toHaveText("₹495");
  await page.getByRole("button", { name: "No GST", exact: true }).click();
  await expect(page.getByTestId("total")).toHaveText("₹450");
  const day = new Date(Date.now() + 5.5 * 3_600_000 - 86_400_000).toISOString().slice(0, 10);
  await page.getByRole("button", { name: /^Bill date/ }).click();
  await page.getByLabel("Bill date", { exact: true }).fill(day);
  await page.getByRole("button", { name: "Remarks" }).click();
  await page.getByRole("textbox", { name: "Remarks" }).fill("Call before coming");
  await page.getByLabel("Delivery at").fill("Site 9");
  await page.getByRole("combobox", { name: "Driver" }).fill("Shyam");
  await page.getByRole("option", { name: /Add Shyam/ }).click();
  await page.getByRole("dialog").getByLabel("Phone number").fill("9810000088");
  await page.getByRole("dialog").getByLabel("Vehicle number").fill("up 16 ab 1234");
  await page.getByRole("dialog").getByRole("button", { name: "Save driver" }).click();
  await expect(page.getByRole("button", { name: "UP16AB1234" })).toHaveAttribute("aria-pressed", "true");
  await walkIn(page);
  await page.getByRole("button", { name: "Save bill, ₹450" }).click();
  await page.getByRole("link", { name: "Open this bill" }).click();
  await expect(page.getByText("Call before coming")).toBeVisible();
  await expect(page.getByText("Not added")).toBeVisible();
  const delivery = page.getByRole("region", { name: "Delivery" });
  await expect(delivery).toContainText("UP16AB1234");
  await delivery.getByRole("button", { name: "Change" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Change" }).click();
  await page.getByRole("dialog").getByRole("combobox", { name: "Driver" }).fill("raju");
  await page.getByRole("option", { name: /Raju/ }).first().click();
  await page.getByRole("button", { name: "HR55A7788" }).click();
  await page.getByRole("button", { name: "Save delivery" }).click();
  await expect(delivery).toContainText("HR55A7788");
  await page.goto(`/sales?day=${day}&type=retail`);
  await expect(page.getByTestId("sales")).toContainText("1 retail bill, ₹450");
  await page.getByRole("link", { name: "Wholesale", exact: true }).click();
  await expect(page.getByText("No wholesale sales on this day")).toBeVisible();
});

test("who has to pay now, by each party's own days", async ({ page }) => {
  await owner(page, 26);
  await page.goto("/customers?show=due");
  await expect(page.getByRole("link", { name: /Ramesh Contractor/ })).toContainText("45 days late"); // 75 days old, 30 to pay
  await expect(page.getByRole("link", { name: /Imran/ })).toContainText("15 days late");
  await page.getByRole("link", { name: /Imran/ }).click();
  await page.getByRole("link", { name: "Change details" }).click();
  await page.getByLabel("Payment days").fill("60");
  await page.getByRole("button", { name: "Save party" }).click();
  await expect(page.getByText(/Next due on/)).toBeVisible();
  await page.goto("/customers?show=due");
  await expect(page.getByRole("link", { name: /Imran/ })).toHaveCount(0);
  await page.goto("/settings/shop");
  await page.getByLabel("Usual payment days").fill("15");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved. New bills use this.")).toBeVisible();
  await page.goto("/customers/new");
  await expect(page.getByLabel("Payment days")).toHaveValue("15");
  await page.getByRole("button", { name: "Supplier", exact: true }).click();
  await page.getByLabel("Name").fill("Delhi Hardware Depot");
  await page.getByLabel(/What the shop owed them/).fill("2500");
  await page.getByRole("button", { name: "Save supplier" }).click();
  await expect(page.getByRole("heading", { name: "Delhi Hardware Depot" })).toBeVisible();
  await expect(page.getByTestId("balance")).toHaveText("₹2,500");
});

test("a purchase with rates and GST, paid in part, then some of it sent back", async ({ page }) => {
  await owner(page, 27);
  await page.goto("/purchases");
  await page.getByRole("main").getByRole("link", { name: "New purchase" }).click();
  await page.getByRole("combobox", { name: "Supplier" }).fill("yamuna");
  await page.getByRole("option", { name: /Yamuna/ }).click();
  await page.getByRole("combobox", { name: "Add what came in" }).fill("fevicol");
  await page.keyboard.press("Enter");
  await page.keyboard.type("10");
  await page.getByLabel("Rate per tub").fill("900");
  await page.getByRole("button", { name: "GST as a percentage" }).click();
  await page.getByRole("button", { name: "Save purchase" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Enter the GST rate" })).toBeVisible();
  await page.getByLabel("GST rate").fill("18");
  await expect(page.getByTestId("total")).toHaveText("₹10,620");
  await page.getByRole("button", { name: "Save purchase" }).click();
  await expect(page.getByRole("heading", { name: "Purchase P/26-27/2" })).toBeVisible();
  await page.getByRole("link", { name: "Send items back" }).click();
  await page.getByLabel(/How many Fevicol/).fill("4");
  await page.getByRole("button", { name: "Save return, ₹4,248" }).click();
  await expect(page.getByRole("heading", { name: "Purchase return PR/26-27/1 is saved" })).toBeVisible();
  await page.goto("/purchase-returns");
  await page.getByRole("link", { name: /PR\/26-27\/1/ }).click();
  await expect(page.getByRole("heading", { name: "Purchase return PR/26-27/1" })).toBeVisible(); // the list has a link with the same name
  await page.getByRole("link", { name: "Yamuna Timber Traders" }).click();
  await expect(page.getByTestId("balance")).toHaveText("₹38,822"); // 32,450 + 10,620 - 4,248
  await openItem(page, "Fevicol SH 5 kg");
  await expect(page.getByText("15 tubs").first()).toBeVisible();
});

test("freight and another charge on a bill, the balance on it, and a return that leaves them", async ({ page }) => {
  await owner(page, 28);
  await newBill(page, "Wholesale");
  await add(page, "kabza", 10); // 531 with GST
  await pickCustomer(page, "ramesh con");
  await page.getByRole("button", { name: "Freight and charges" }).click();
  await page.getByLabel("Freight").fill("250");
  await page.getByLabel("Other charge").fill("100");
  await expect(page.getByTestId("total")).toHaveText("₹881");
  await expect(page.getByText("Will owe ₹14,458 after this bill")).toBeVisible();
  await page.getByRole("button", { name: /Save bill/ }).click();
  await expect(page.getByText("Write what the other charge is for")).toBeVisible();
  await page.getByLabel("What for").fill("Loading");
  await page.getByRole("button", { name: "Save bill, ₹881" }).click();
  await page.getByRole("link", { name: "Open this bill" }).click();
  await expect(page).toHaveURL(/\/bills\/[0-9a-f-]{36}$/);
  const bill = page.url();
  await expect(page.getByRole("main")).toContainText(/Freight\s*250.00\s*Loading\s*100.00/);
  const balance = page.getByRole("region", { name: "Balance printed on the bill" });
  await expect(balance).toContainText(/Before this bill\s*₹13,577\s*After it\s*₹14,458\s*Last payment\s*₹5,000/);
  const pdf = await page.request.get(`/api/files/bill/${bill.split("/").pop()}`);
  expect([pdf.status(), pdf.headers()["content-type"]]).toEqual([200, "application/pdf"]);

  await page.getByRole("link", { name: "Return items" }).click();
  await expect(page.getByText("₹350 for freight and other charges on this bill is not given back.")).toBeVisible();
  await page.getByLabel(/How many SS hinge/).fill("10");
  await page.getByRole("button", { name: "Save return, ₹531" }).click();
  await expect(page.getByRole("heading", { name: /is saved/ })).toBeVisible();
  await openCustomer(page, "Ramesh Contractor");
  await expect(page.getByTestId("balance")).toHaveText("₹13,927");
  await page.goto(bill);
  await expect(balance).toContainText("₹14,458"); // as it was when it was saved
});

test("what a party paid last time is shown, and used with one press", async ({ page }) => {
  await owner(page, 29);
  await newBill(page, "Wholesale");
  await add(page, "kabza", 10);
  const price = page.getByRole("textbox", { name: "Price of SS hinge 4 inch" });
  await expect(page.getByText(/Last time they paid|Same price as last time/)).toHaveCount(0); // no party yet
  await pickCustomer(page, "imran");
  await expect(page.getByText(/^Same price as last time/).filter({ visible: true })).toBeVisible(); // 45, in the demo data
  await price.fill("43");
  await expect(page.getByText(/^Last time they paid ₹45/).filter({ visible: true })).toBeVisible();
  await page.getByRole("button", { name: "Save bill, ₹507" }).click();
  await expect(page.getByRole("heading", { name: /is saved/ })).toBeVisible();
  await newBill(page, "Wholesale");
  await add(page, "kabza", 10);
  await pickCustomer(page, "imran");
  await expect(page.getByTestId("total")).toHaveText("₹531"); // it never changes the price by itself
  await page.getByRole("button", { name: "Use ₹43" }).filter({ visible: true }).click();
  await expect(price).toHaveValue("43");
  await expect(page.getByTestId("total")).toHaveText("₹507");
  await expect(page.getByText(/^Same price as last time/).filter({ visible: true })).toBeVisible();
});

test("a party pays a supplier directly: both balances, not the drawer, and it can be cancelled", async ({ page, browser }) => {
  await owner(page, 30);
  await openCustomer(page, "Ramesh Contractor");
  await page.getByRole("link", { name: "They paid a supplier" }).click();
  await expect(page.getByRole("combobox", { name: "Party who paid" })).toHaveValue("Ramesh Contractor");
  await page.getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByText("Choose the supplier from the list")).toBeVisible();
  await page.getByRole("combobox", { name: "Supplier who got it" }).fill("yamuna");
  await page.getByRole("option", { name: /Yamuna/ }).click();
  await page.getByLabel("Amount").fill("3577");
  await page.getByLabel("Note").fill("For the Dwarka site");
  await expect(page.getByText("Owes ₹13,577, then owes ₹10,000")).toBeVisible();
  await expect(page.getByText("Shop owes them ₹32,450, then shop owes them ₹28,873")).toBeVisible();
  await page.getByRole("button", { name: "Save, ₹3,577" }).click();
  await expect(page.getByRole("status")).toContainText("Saved. Ramesh Contractor paid ₹3,577 to Yamuna Timber Traders.");
  const row = page.getByLabel("Saved direct payments").locator(".row", { hasText: "For the Dwarka site" });
  await expect(row).toContainText("₹3,577");
  await page.goto("/today");
  await expect(page.getByTestId("drawer")).toHaveText("₹5,543"); // 543 sale + 5,000 dues, as before
  await page.getByRole("button", { name: /^UPI/ }).click();
  await expect(page.getByRole("region", { name: "Cross entries" })).toContainText("₹3,577");
  await openCustomer(page, "Ramesh Contractor");
  await expect(page.getByTestId("balance")).toHaveText("₹10,000");
  await expect(page.getByText("Paid directly to Yamuna Timber Traders")).toBeVisible();

  await page.goto("/payments?direct=1");
  await row.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Wrong person" }).click();
  await page.getByRole("button", { name: "Cancel this entry" }).click();
  await expect(row).toContainText("Cancelled. Wrong person");
  await row.getByRole("link", { name: "Yamuna Timber Traders" }).click();
  await expect(page.getByTestId("balance")).toHaveText("₹32,450");
  await expect(page.getByText("Direct payment by Ramesh Contractor cancelled")).toBeVisible();

  const { url, id } = { url: page.url(), id: page.url().split("/").pop() };
  await worker(page);
  await page.goto(`/payments?direct=1&supplier=${id}`);
  await expect(page.getByRole("link", { name: "Party paid supplier" })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Supplier who got it" })).toHaveCount(0);
  await page.goto(url);
  await expect(page.getByRole("heading", { name: "Yamuna Timber Traders", level: 1 })).toBeVisible();
  for (const name of ["Change the balance", "A party paid them"]) await expect(page.getByText(name)).toHaveCount(0);
  const stranger = await (await browser.newContext()).newPage();
  expect(await (await stranger.request.get(`http://localhost:3100/api/last-prices/${id}`)).json()).toEqual({}); // not signed in
  await stranger.context().close();
});

test("the owner changes a party's and a supplier's balance without money, and takes it back", async ({ page }) => {
  await owner(page, 31);
  await openCustomer(page, "Ramesh Contractor");
  await page.getByRole("button", { name: "Change the balance" }).click();
  const box = page.getByRole("dialog"), save = box.getByRole("button", { name: "Save the change" });
  await expect(save).toBeDisabled();
  await box.getByLabel("By how much").fill("577");
  await box.getByRole("button", { name: "Small difference" }).click();
  await expect(box).toContainText("They owe ₹13,577 now. After this: They owe ₹13,000");
  await save.click();
  await expect(page.getByTestId("balance")).toHaveText("₹13,000");
  const entry = page.locator(".row", { hasText: "Balance changed" });
  await expect(entry).toContainText("Small difference");
  await entry.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Wrong amount" }).click();
  await page.getByRole("button", { name: "Cancel this entry" }).click();
  await expect(page.getByTestId("balance")).toHaveText("₹13,577");
  await expect(page.getByText("Balance change cancelled")).toBeVisible();

  await page.goto("/customers?show=suppliers");
  await page.getByRole("link", { name: /Yamuna/ }).click();
  await page.getByRole("button", { name: "Change the balance" }).click();
  await box.getByRole("button", { name: "The shop owes more" }).click();
  await box.getByLabel("By how much").fill("50");
  await box.getByLabel("Why").fill("Tempo they paid for");
  await expect(box).toContainText("After this: The shop owes them ₹32,500");
  await save.click();
  await expect(page.getByTestId("balance")).toHaveText("₹32,500");
});

test("leaving a bill clears it, after asking when it has items", async ({ page }) => {
  await owner(page, 33);
  const retail = page.getByRole("button", { name: /^Retail / }), box = page.getByRole("dialog", { name: "Leave this bill?" });
  const parties = page.getByRole("link", { name: "Parties", exact: true }), sales = page.getByRole("heading", { name: "Sales", level: 1 });
  // Only a party on it: nothing is asked, and nothing is kept
  await page.goto("/sales");
  await page.getByRole("main").getByRole("link", { name: "New bill" }).click();
  await page.getByRole("button", { name: /^Wholesale / }).click();
  await pickCustomer(page, "sunita");
  await parties.click();
  await expect(page.getByRole("heading", { name: "Parties", level: 1 })).toBeVisible();
  await page.goBack();
  await expect(retail).toBeVisible();

  // With items, a link asks. Staying keeps everything
  await page.goto("/sales");
  await page.getByRole("main").getByRole("link", { name: "New bill" }).click();
  await page.getByRole("button", { name: /^Wholesale / }).click();
  await pickCustomer(page, "sunita");
  await add(page, "kabza", 7);
  await parties.click();
  await expect(box).toContainText("1 item, ₹372 for Sunita Interiors. Leaving clears all of it.");
  await box.getByRole("button", { name: "Stay on the bill" }).click();
  await expect(page.getByLabel("Count of SS hinge 4 inch")).toHaveValue("7");
  // So does the back button, twice in a row
  for (const how of ["Stay on the bill", "Leave and clear"]) {
    await page.goBack();
    await expect(box).toBeVisible();
    await expect(page).toHaveURL(/bills\/new$/);
    await box.getByRole("button", { name: how }).click();
  }
  await expect(sales).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "New bill" }).click();
  await expect(retail).toBeVisible();

  // Held for later, then away. A held bill that was not changed does not ask again
  await retail.click();
  await walkIn(page);
  await add(page, "kabza", 2);
  await page.getByRole("link", { name: "Stock", exact: true }).click();
  await box.getByRole("button", { name: /Hold it for later/ }).click();
  await expect(page.getByRole("heading", { name: "Stock", level: 1 })).toBeVisible();
  await page.goBack(); // to the bill's page, once, and it is empty
  await expect(retail).toBeVisible();
  await page.goBack();
  await expect(sales).toBeVisible();
  await page.getByRole("link", { name: /Walk-in, ₹106/ }).click();
  await expect(page.getByLabel("Count of SS hinge 4 inch")).toHaveValue("2");
  await expect(page.getByText("Cash ₹106")).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Back" }).click();
  await expect(sales).toBeVisible();
  await expect(page.getByRole("link", { name: /Walk-in, ₹106/ })).toBeVisible();

  // The menu's own "New bill" starts over, and so does a reload
  await page.getByRole("navigation").getByRole("link", { name: "New bill" }).click();
  await retail.click();
  await add(page, "kabza", 1);
  await page.getByRole("navigation").getByRole("link", { name: "New bill" }).click();
  await box.getByRole("button", { name: "Leave and clear" }).click();
  await expect(retail).toBeVisible();
  await retail.click();
  await add(page, "kabza", 1);
  page.once("dialog", (d) => (expect(d.type()).toBe("beforeunload"), d.accept()));
  await page.reload();
  await expect(retail).toBeVisible();
});

test("a whole bill with only the keyboard: party, items, driver, save", async ({ page }) => {
  await owner(page, 34);
  await page.goto("/bills/new");
  await expect(page.getByRole("button", { name: /^Retail / })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("combobox", { name: "Customer" })).toBeFocused();
  await page.keyboard.press("Enter"); // a walk-in
  await expect(page.getByText("Pays now, in full")).toBeVisible();
  const item = page.getByRole("combobox", { name: "Add an item" }), save = page.getByRole("button", { name: /^Save bill/ });
  await expect(item).toBeFocused();
  await page.keyboard.type("kabza");
  await expect(matches(page).first()).toBeVisible();
  await page.keyboard.press("Enter");
  await page.keyboard.type("10");
  await page.keyboard.press("Enter");
  await expect(item).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("combobox", { name: "Driver" })).toBeFocused();
  await page.keyboard.type("raju");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Delivery at")).toBeFocused();
  await page.keyboard.type("Site 9");
  await page.keyboard.press("Enter");
  await expect(save).toBeFocused();
  // A walk-in cannot owe. A saved customer can, and is on credit without choosing it
  await expect(page.getByText("Cash ₹531")).toBeVisible();
  await payBy(page, "Cash", "500");
  await expect(page.getByRole("dialog")).toContainText("A walk-in pays in full. Take ₹31 more, or choose a saved customer");
  await expect(page.getByRole("dialog").getByRole("button", { name: /On credit/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Change the customer" }).click();
  await pickCustomer(page, "sunita");
  await expect(page.getByText("On credit", { exact: true })).toBeVisible();
  await save.click();
  await expect(page.getByText("₹531 on credit", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Close" }).click();
  await expect(page.getByRole("heading", { name: "Sales", level: 1 })).toBeVisible();
});

test("a party over the limit pays old dues without leaving the bill", async ({ page }) => {
  await owner(page, 35);
  await newBill(page, "Wholesale");
  await pickCustomer(page, "ramesh kumar");
  await add(page, "mortise", 7);
  await page.getByRole("button", { name: "Take a payment now" }).click();
  await page.getByRole("button", { name: "Save payment, ₹1,977" }).click();
  await expect(page.getByText("₹1,977 from Ramesh Kumar is saved.")).toBeVisible();
  await expect(page.getByText("Over the credit limit")).toHaveCount(0);
  await page.getByRole("button", { name: "Save bill, ₹11,977" }).click();
  await expect(page.getByRole("heading", { name: /is saved/ })).toBeVisible();
});

test("the owner lands on Reports, changes what it shows, and finds Today on it", async ({ page, browser }) => {
  await owner(page, 36);
  await expect(page).toHaveURL(/\/reports$/);
  const total = page.getByTestId("total"), sales = page.getByRole("region", { name: "Sales over time" });
  await expect(total).toHaveText("₹20,788"); // 24,530 on the bills, with GST
  await expect(page.getByText(/The bills came to ₹24,530/)).toBeVisible();
  await sales.getByRole("button", { name: "Quantity" }).click();
  await expect(total).toHaveText("320 sq ft");
  await sales.getByRole("button", { name: "pieces" }).click();
  await expect(total).toHaveText("14 pieces");

  await sales.getByRole("combobox", { name: "Only some items" }).fill("mr ply");
  await matches(page).first().click();
  await expect(total).toHaveText("128 sq ft");
  await sales.getByRole("link", { name: "year" }).click();
  await expect(page).toHaveURL(/by=year/);
  await expect(total).toHaveText("128 sq ft"); // still quantity, still the one item
  await sales.getByText("The same as a list").click();
  await expect(sales.getByRole("cell", { name: "128", exact: true })).toBeVisible();
  await sales.getByRole("button", { name: "All items" }).click();
  await expect(sales.getByRole("group", { name: "Items shown" })).toHaveCount(0);

  // The others come when they are scrolled to
  await expect(page.getByRole("region", { name: "Top parties" }).getByRole("link", { name: /Imran Furniture Works/ })).toContainText("₹10,344");
  const owes = page.getByRole("region", { name: "Who owes, and for how long" });
  await owes.scrollIntoViewIfNeeded();
  await owes.getByText("61 to 90 days").click();
  await expect(owes.getByRole("link", { name: /Ramesh Contractor/ })).toContainText("₹13,577");

  await page.getByRole("button", { name: "Change dates" }).click();
  await page.getByRole("dialog").getByLabel("From").fill("2020-01-01");
  await page.getByRole("dialog").getByLabel("To").fill("2020-02-01");
  await page.getByRole("button", { name: "Show these dates" }).click();
  await expect(page.getByTestId("range")).toHaveText("1 Jan 2020 to 1 Feb 2020");
  await expect(sales.getByText("Nothing was sold in these dates")).toBeVisible();
  await page.getByRole("navigation", { name: "Reports or today" }).getByRole("link", { name: "Today" }).click();
  await expect(page.getByTestId("drawer")).toBeVisible();

  // One report fails: it says so, and the rest stay
  const other = await another(browser, 36);
  await other.route("**/api/reports/parties*", (r) => r.abort());
  await other.reload();
  const parties = other.getByRole("region", { name: "Top parties" });
  await parties.scrollIntoViewIfNeeded();
  await expect(parties.getByRole("alert")).toContainText("could not be loaded");
  await other.unroute("**/api/reports/parties*");
  await parties.getByRole("button", { name: "Try again" }).click();
  await expect(parties.getByRole("link", { name: /Imran/ })).toBeVisible();
  await other.context().close();
  await worker(page);
  await expect(page).toHaveURL(/\/sales$/);
  expect((await page.request.get("/api/reports/owes", { headers: { "x-shop": (await page.locator("[data-shop]").getAttribute("data-shop"))! } })).status()).toBe(403);
});

test("the owner writes what went out, sees it on its tab, and a cheque goes to the bank and bounces", async ({ page }) => {
  await owner(page, 37);
  await page.goto("/today");
  const drawer = page.getByTestId("drawer"), box = page.getByRole("dialog", { name: "Add entry" }), add = page.getByRole("button", { name: "Add entry" });
  await expect(drawer).toHaveText("₹5,543");
  await add.click();
  await box.getByRole("button", { name: /^Save/ }).click();
  await expect(box.getByRole("alert")).toHaveText("Choose what it was for");
  await box.getByRole("button", { name: "Petrol" }).click();
  await box.getByLabel("Amount").fill("620");
  await expect(box.getByText("Drawer after this")).toHaveCount(0); // what was in it at the start is not known yet
  await box.getByRole("button", { name: "Save, ₹620" }).click();
  await expect(page.getByText("Petrol, ₹620 saved")).toBeVisible();
  await expect(drawer).toHaveText("₹4,923");

  // An advance, then it is cut from the salary
  await add.click();
  await box.getByRole("button", { name: "Advance", exact: true }).click();
  await box.getByRole("button", { name: /^Mohan/ }).click();
  await box.getByLabel("Amount").fill("2000");
  await box.getByRole("button", { name: "Save, ₹2,000" }).click();
  await expect(page.getByRole("row", { name: /Advance, Mohan/ })).toContainText("₹2,000");
  await add.click();
  await box.getByRole("button", { name: "Salary", exact: true }).click();
  await box.getByRole("button", { name: /^Mohan.*Advance open ₹2,000/ }).click();
  await box.getByLabel("Salary this month").fill("12000");
  await box.getByRole("button", { name: "Bank" }).last().click();
  await box.getByRole("button", { name: "Save, ₹10,000" }).click();
  await expect(page.getByRole("group", { name: "Cash, UPI or bank" }).getByRole("button", { name: /^Bank/ })).toHaveAttribute("aria-pressed", "true"); // its own tab opens
  await expect(page.getByRole("row", { name: /Salary, Mohan/ })).toContainText("₹10,000");
  await expect(drawer).toHaveText("₹2,923");

  // Home, and a wrong entry crossed out
  await add.click();
  await box.getByRole("button", { name: "Home" }).click();
  await box.getByRole("button", { name: "Brought back" }).click();
  await box.getByLabel("Amount").fill("500");
  await box.getByRole("button", { name: /^Save/ }).click();
  await expect(box.getByRole("alert")).toHaveText("Only ₹0 is at home");
  await box.getByRole("button", { name: "Taken home" }).click();
  await box.getByRole("button", { name: "Save, ₹500" }).click();
  await expect(page.locator(".panel", { hasText: "Still the shop’s money" })).toContainText("₹500");
  await page.getByRole("button", { name: /^Petrol/ }).click();
  await page.getByRole("button", { name: "Cancel this entry" }).click();
  await expect(page.getByText("Petrol is cancelled")).toBeVisible();
  await expect(drawer).toHaveText("₹3,043");

  await page.goto("/payments");
  await page.getByRole("combobox", { name: "From" }).fill("sunita");
  await page.getByRole("option", { name: /Sunita/ }).click();
  await page.getByLabel("Method").first().selectOption("cheque");
  await page.getByLabel("Amount").first().fill("1000");
  await page.getByLabel("Note").first().fill("004512");
  await page.getByRole("button", { name: /^Save payment/ }).click();
  await expect(page.getByText(/1 payment saved/)).toBeVisible();
  await page.goto("/today");
  await page.getByRole("group", { name: "Cash, UPI or bank" }).getByRole("button", { name: /^Bank/ }).click();
  const cheque = page.getByRole("row", { name: /Sunita/ });
  await cheque.getByRole("checkbox").check();
  await expect(cheque.getByRole("checkbox")).toBeChecked();
  await cheque.getByRole("button").click();
  await page.getByRole("button", { name: /^Put in the bank/ }).click();
  await expect(page.getByText("The cheque went to the bank")).toBeVisible();
  await expect(cheque.getByRole("checkbox")).not.toBeChecked(); // now it waits for the bank
  await cheque.getByRole("button").click();
  await page.getByRole("button", { name: /^It bounced/ }).click();
  await expect(page.getByText("The cheque bounced")).toBeVisible();
});

test("a worker adds an expense on the Sales page, sees only their own, and never sees Today", async ({ page }) => {
  await owner(page, 38);
  await page.goto("/sales");
  await page.getByRole("button", { name: "Add expense" }).click();
  const box = page.getByRole("dialog", { name: "Add expense" });
  await box.getByRole("button", { name: "Freight" }).click();
  await box.getByLabel("Amount").fill("900");
  await box.getByRole("button", { name: "Save, ₹900" }).click();
  await expect(page.getByText("Freight, ₹900 saved")).toBeVisible();

  await worker(page);
  await page.goto("/sales");
  await page.getByRole("button", { name: "Add expense" }).click();
  await expect(box.getByText("Freight, ₹900")).toHaveCount(0);
  await expect(box.getByRole("region", { name: "Written by you today" })).toHaveCount(0);
  await expect(box.getByRole("button", { name: "Salary" })).toHaveCount(0);
  await box.getByRole("button", { name: "Other" }).click();
  await box.getByLabel("What was it?").fill("Courier");
  await box.getByLabel("Amount").fill("80");
  await box.getByRole("button", { name: "Save, ₹80" }).click();
  await page.getByRole("button", { name: "Add expense" }).click();
  const own = box.getByRole("region", { name: "Written by you today" });
  await expect(own).toContainText("Courier");
  await expect(own).not.toContainText("Freight");
  await own.getByRole("button", { name: "Cancel" }).click();
  await expect(own).toContainText("Cancelled");
  await page.goto("/today");
  await expect(page).not.toHaveURL(/today/);
  await page.goto("/today/close");
  await expect(page).not.toHaveURL(/today/);
});

test("a walk-in pays our supplier for part of a bill, the rest in cash", async ({ page }) => {
  await owner(page, 39);
  await newBill(page);
  await add(page, "kabza", 10);
  await walkIn(page);
  await expect(page.getByTestId("total")).toHaveText("₹531");
  await page.getByRole("button", { name: "Change how they pay" }).click();
  const box = page.getByRole("dialog", { name: "How do they pay?" });
  await box.getByRole("button", { name: /^Paid to supplier/ }).click();
  await box.getByRole("combobox", { name: "Which supplier?" }).fill("yamuna");
  await page.getByRole("option", { name: /Yamuna/ }).click();
  await box.getByLabel("Amount").fill("431");
  await expect(box.getByText("The shop owes Yamuna Timber Traders ₹431 less.")).toBeVisible();
  await box.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("Paid to Yamuna Timber Traders ₹431, Cash ₹100")).toBeVisible();
  await page.getByRole("button", { name: /^Save bill/ }).click();
  await expect(page.getByText("₹431 was paid to Yamuna Timber Traders. The shop owes them that much less.")).toBeVisible();
  await page.getByRole("link", { name: "Open this bill" }).click();
  await expect(page.getByText("Paid to Yamuna Timber Traders")).toBeVisible();
  await page.goto("/today");
  await expect(page.getByTestId("drawer")).toHaveText("₹5,643"); // only the ₹100
  await page.getByRole("button", { name: /^UPI/ }).click();
  await expect(page.getByRole("region", { name: "Cross entries" })).toContainText("₹431");
});
