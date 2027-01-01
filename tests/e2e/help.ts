import { expect, type Browser, type Page } from "@playwright/test";

/** Matches under a search box, not the choices of a dropdown. */
export const matches = (page: Page) => page.getByRole("listbox").getByRole("option");

/** Shop n belongs to one test only. See prepare.ts. */
export const phoneOf = (n: number) => String(9_000_000_000 + n);

/** Ticks everything on the tab that is open. */
export async function tickAll(page: Page) {
  const boxes = page.getByRole("checkbox", { name: /^Checked:/ });
  await expect(boxes.first()).toBeVisible();
  for (const box of await boxes.all()) await box.check();
}

export async function owner(page: Page, shop: number) {
  await page.goto("/sign-in");
  await page.getByRole("button", { name: /Owner: sign in/ }).click();
  await page.getByLabel("Phone number").fill(phoneOf(shop));
  await page.getByLabel("Password").fill("demo-1234");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("link", { name: "Malik ji" })).toBeVisible();
}
export async function superAdmin(page: Page, password = "demo-admin-1234") {
  await page.goto("/admin/sign-in");
  await page.getByLabel("Phone number").fill(phoneOf(0));
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "All shops" })).toBeVisible();
}
/** Signs the current person out and a worker in, on the same device. */
export async function worker(page: Page, name = "Suresh", pin = "1234") {
  await page.goto("/settings");
  await page.getByRole("button", { name: /Sign out/ }).click();
  await page.getByRole("button", { name }).click();
  await page.getByLabel("PIN", { exact: true }).fill(pin);
  await page.getByRole("button", { name: "Open" }).click();
  await expect(page.getByRole("link", { name: new RegExp(`^${name}`) })).toBeVisible();
}
/** A second screen for the same shop. */
export async function another(browser: Browser, shop: number) {
  const page = await (await browser.newContext()).newPage();
  await owner(page, shop);
  return page;
}
/** Opens a new bill and answers the first question. */
export async function newBill(page: Page, kind: "Retail" | "Wholesale" = "Retail") {
  await page.goto("/bills/new");
  await page.getByRole("button", { name: new RegExp(`^${kind} `) }).click();
}
/** Adds an item on a laptop: type, Enter, count, Enter. */
export async function add(page: Page, words: string, count: number) {
  const box = page.getByRole("combobox", { name: "Add an item" });
  await box.fill(words);
  await expect(matches(page).first()).toBeVisible();
  await box.press("Enter");
  await page.keyboard.type(String(count));
  await page.keyboard.press("Enter");
  await expect(box).toBeFocused();
}
export async function pickCustomer(page: Page, name: string) {
  const box = page.getByRole("combobox", { name: /^(Customer|Party)$/ });
  await box.fill(name);
  await expect(matches(page).first()).toBeVisible();
  await box.press("Enter");
}
/** On a retail bill: no account, pays now. */
export async function walkIn(page: Page) {
  await page.getByRole("combobox", { name: "Customer" }).click();
  await page.getByRole("option", { name: /Walk-in, no name/ }).click();
}
/** Opens the box behind the quiet line next to Save. */
export async function payBy(page: Page, method: string, amount?: string) {
  await page.getByRole("button", { name: "Change how they pay" }).click();
  await page.getByRole("dialog").getByRole("button", { name: method, exact: true }).click();
  if (amount) await page.getByRole("dialog").getByLabel(`${method} received`).fill(amount);
}
export async function openCustomer(page: Page, name: string) {
  await page.goto("/customers");
  await page.getByRole("searchbox").fill(name);
  await page.getByRole("link", { name: new RegExp(name) }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
}
export async function openItem(page: Page, name: string) {
  await page.goto("/stock");
  await page.getByRole("searchbox").fill(name);
  await page.getByRole("main").getByRole("link", { name: new RegExp(name) }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
}
