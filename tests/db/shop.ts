import { randomUUID } from "node:crypto";
import PDFDocument from "pdfkit";
import pg from "pg";
import type { z } from "zod";
import { actions, type Actions } from "@/server/actions";
import { checkBooks } from "@/server/books";
import { loadUser, makeCtx, type Ctx, type User } from "@/server/context";
import { inBusiness, Tx } from "@/server/db";
import { summary, TABS, toCheck, type Tab } from "@/server/summary";
import { runAction } from "@/server/run";
import { createBusiness } from "@/server/setup";

export const uuid = randomUUID;
let admin: pg.Pool;
/** Reads across businesses. Only tests and scripts can. */
export function asAdmin<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  admin ??= new pg.Pool({ connectionString: process.env.DATABASE_ADMIN_URL, max: 3 });
  return admin.connect().then(async (c) => {
    try { return await work(new Tx(c)); } finally { c.release(); }
  });
}
/** Before a test drops the database it used. */
export const closeAdmin = () => admin?.end();
export const OWNER_PIN = "9876";

type Raw<K extends keyof Actions> = z.input<Actions[K]["input"]>;
type Bill = Omit<Raw<"saveBill">, "saleType"> & { saleType?: "retail" | "wholesale" };
/** Bills in the tests are retail unless they say otherwise. */
type In<K extends keyof Actions> = K extends "saveBill" ? Bill : K extends "askOwner" ? Omit<Raw<"askOwner">, "bill"> & { bill: Bill } : Raw<K>;
const fill = (name: string, i: unknown) => (name === "saveBill" ? { saleType: "retail", ...(i as object) } : name === "askOwner" ? { ...(i as object), bill: { saleType: "retail", ...(i as { bill: object }).bill } } : i);
type Out<K extends keyof Actions> = Awaited<ReturnType<Actions[K]["run"]>>;
export type Shop = Awaited<ReturnType<typeof openShop>>;

/** A small shop with an owner, a worker (prices down to 5% below normal), a few items and two customers. */
export async function openShop() {
  const { businessId, ownerId } = await asAdmin((tx) => createBusiness(tx, {
    name: "Test Ply", stateCode: "07", ownerName: "Dad", phone: String(6e9 + Math.floor(Math.random() * 3.9e9)), password: "password-1", pin: OWNER_PIN,
  }));
  const load = (id: string) => inBusiness(businessId, (tx) => loadUser(tx, id)) as Promise<User>;
  const owner = await load(ownerId);
  const as = (user: User) => <K extends keyof Actions>(name: K, input: In<K>) =>
    runAction(actions[name] as never, { businessId, user }, fill(name, input)) as Promise<Out<K>>;
  const o = as(owner);
  const { id: workerId } = await o("saveWorker", { name: "Suresh", pin: "1234", maxDiscountBp: 500, maxCreditPerBill: null });
  const db = <T>(sql: string, p: unknown[] = []) => inBusiness(businessId, (tx) => tx.many<T>(sql, p));

  const product = async (p: Partial<z.input<Actions["saveProduct"]["input"]>> & { opening?: number }) => {
    const { opening = 0, ...rest } = p;
    const { id } = await o("saveProduct", { name: "Item", unit: "each", word: "piece", rate: 10000, gstBp: 1800, sizes: [{ opening }], ...rest });
    return { id, items: (await db<{ id: string }>("select id from stock_items where product_id = $1 order by length desc nulls last", [id])).map((s) => s.id) };
  };
  const ply = await product({ name: "BWP ply 18 mm", unit: "sqft", dimUnit: "ft", word: "sheet", rate: 11000, hsn: "4412", sizes: [{ length: 8, width: 4, opening: 40, lowLevel: 10 }, { length: 7, width: 4, opening: 5 }] });
  const hinge = await product({ name: "SS hinge", rate: 4500, opening: 100, hsn: "8302" });
  const ramesh = (await o("saveCustomer", { name: "Ramesh", phone: "9810000012", creditLimit: 5000000, address: "Sector 14" })).id;
  const haryana = (await o("saveCustomer", { name: "Gurgaon Interiors", phone: "9810000013", creditLimit: 5000000, stateCode: "06", address: "Gurgaon" })).id;

  return {
    businessId, owner: o, worker: as(await load(workerId)), workerId, as, load, db, product, ply, hinge, ramesh, haryana,
    sheets: (qty: number, more = {}) => ({ productId: ply.id, stockItemId: ply.items[0], qty, rate: 11000, ...more }),
    hinges: (qty: number, more = {}) => ({ productId: hinge.id, stockItemId: hinge.items[0], qty, rate: 4500, ...more }),
    stock: async (id: string) => (await db<{ qty: number }>("select qty from stock_items where id = $1", [id]))[0].qty,
    /** What the shop owes a supplier */
    due: async (id: string) => (await db<{ balance: number }>("select balance from suppliers where id = $1", [id]))[0].balance,
    owes: async (id: string) => (await db<{ balance: number }>("select balance from customers where id = $1", [id]))[0].balance,
  };
}

/** Saves a bill that must go through. */
export async function sell(call: Shop["owner"], bill: Omit<Bill, "requestId"> & { requestId?: string }) {
  const r = await call("saveBill", { requestId: uuid(), ...bill });
  if (!r.saved) throw new Error("needs OK: " + r.needsOk!.join(" "));
  return r.saved;
}
export const booksAreRight = () => asAdmin(checkBooks);

/** Ticks what is on the day's lists, on one tab or on all of them. */
export async function tick(s: Shop, day: string, tabs: readonly Tab[] = TABS) {
  const list = await reader(s)((c) => summary(c, day));
  for (const tab of tabs) for (const l of toCheck(list.tabs[tab])) if (!l.checked) await s.owner("tickEntry", { day, tab, subject: l.subject!, checked: true });
}

/** Reads the way a page does, as the owner or another person of the shop. */
export const reader = (s: Shop) => async <T>(work: (c: Ctx) => Promise<T>, userId?: string) => {
  const user = await s.load(userId ?? (await s.db<{ id: string }>("select id from users where role = 'owner'"))[0].id);
  return inBusiness(s.businessId, (tx) => work(makeCtx(tx, s.businessId, user)));
};

/**
 * A bill the way it was written before 0005: only the columns of 0004. Hinges with 18% GST, in the same state.
 * `off` is a discount per bill from when discounts were given. `account`: with its stock and dues, not only the paper.
 */
export async function oldBill(tx: Tx, s: Shop, b: { customerId: string | null; number: string; fy: string; seq: number; day: string; qty: number; rate: number; off?: number; paid?: number; account?: boolean }) {
  const business_id = s.businessId, { id: created_by } = await tx.one("select id from users where business_id = $1 and role = 'owner'", [business_id]);
  const gross = b.qty * b.rate, off = b.off ?? 0, taxable = gross - off, half = Math.round((taxable * 9) / 100), exact = taxable + 2 * half, total = Math.round(exact / 100) * 100, paid = b.paid ?? 0;
  const bill_id = await tx.insert("bills", {
    business_id, request_id: uuid(), number: b.number, fy: b.fy, seq: b.seq, bill_date: b.day, created_by, customer_id: b.customerId, customer_name: b.customerId ? "Old party" : "", place_state: "07", inter_state: false,
    gross, line_discount: 0, bill_discount: off, taxable, cgst: half, sgst: half, igst: 0, round_off: total - exact, total, paid, credit: total - paid, discount_bp: 0, sale_type: "wholesale", gst_mode: "item",
  });
  await tx.insert("bill_items", {
    business_id, bill_id, line_no: 1, product_id: s.hinge.id, stock_item_id: s.hinge.items[0], stock_qty: b.account ? b.qty : 0, name: "SS hinge", hsn: "8302", unit: "each", word: "piece", uqc: "NOS",
    qty: b.qty, rate: b.rate, list_rate: b.rate, gross, discount: 0, bill_discount: off, taxable, gst_bp: 1800, cgst: half, sgst: half, igst: 0,
  });
  const entry = { business_id, customer_id: b.customerId, entry_date: b.day, bill_id, user_id: created_by };
  if (b.account) await tx.insert("stock_movements", { business_id, stock_item_id: s.hinge.items[0], delta: -b.qty, kind: "sale", bill_id, user_id: created_by });
  if (b.account && b.customerId) await tx.insert("customer_entries", { ...entry, kind: "bill", amount: total });
  if (paid) {
    const payment_id = await tx.insert("payments", { business_id, request_id: uuid(), direction: "in", customer_id: b.customerId, amount: paid, method: "cash", paid_on: b.day, bill_id, at_sale: true, created_by });
    if (b.account && b.customerId) await tx.insert("customer_entries", { ...entry, kind: "payment_in", amount: -paid, payment_id });
  }
  return { id: bill_id, total };
}

/** Everything written on a paper, in order, with where it starts and where the next line would. */
export async function written(make: () => Promise<Buffer>) {
  const lines: { text: string; x: number; y: number; end: number }[] = [], page = PDFDocument.prototype as unknown as { text: (...a: unknown[]) => { y: number } }, real = page.text;
  page.text = function (this: { x: number; y: number }, text: unknown, x?: unknown, y?: unknown, ...more: unknown[]) {
    const at = { text: String(text), x: typeof x === "number" ? x : this.x, y: typeof y === "number" ? y : this.y };
    const out = real.call(this, text, x, y, ...more);
    lines.push({ ...at, end: out.y });
    return out;
  };
  try {
    const file = await make();
    if (file.subarray(0, 5).toString() !== "%PDF-") throw new Error("not a PDF");
    return { lines, all: lines.map((l) => l.text).join("\n") };
  } finally { page.text = real; }
}
