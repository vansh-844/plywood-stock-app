import { beforeAll, describe, expect, it } from "vitest";
import { addDays, today } from "@/lib/dates";
import { makeCtx, type Ctx } from "@/server/context";
import { inBusiness } from "@/server/db";
import { gstFile, gstReport } from "@/server/gst";
import { billPdf, creditNotePdf, receiptPdf, statementPdf } from "@/server/pdf";
import * as q from "@/server/queries";
import { asAdmin, openShop, reader, sell, tick, uuid, type Shop } from "./shop";

let s: Shop, registered: string;
const read = <T>(work: (c: Ctx) => Promise<T>, worker = false) => inBusiness(s.businessId, async (tx) =>
  work(makeCtx(tx, s.businessId, (await s.load(worker ? s.workerId : (await tx.one("select id from users where role = 'owner'")).id)))));
const cash = (amount: number) => [{ method: "cash" as const, amount }];
const month = today().slice(0, 7);

beforeAll(async () => {
  s = await openShop();
  registered = (await s.owner("saveCustomer", { name: "Imran Furniture", gstin: "07AAPFU0939F1ZX", address: "Karol Bagh", creditLimit: 900000000 })).id;
  await asAdmin((tx) => tx.many("update customers set credit_limit = 900000000 where id = $1", [s.haryana])); // room for one large bill
});

describe("GST file", () => {
  it("puts every bill and return in one group, and the groups add up", async () => {
    await sell(s.owner, { customerId: registered, lines: [s.sheets(2), s.hinges(10)] });
    const back = await sell(s.owner, { customerId: registered, lines: [s.sheets(4)] });
    const [line] = await s.db<{ id: string }>("select id from bill_items where bill_id = $1", [back.id]);
    await s.owner("returnItems", { requestId: uuid(), billId: back.id, items: [{ billItemId: line.id, qty: 1 }], restock: true, settle: "balance" });
    await sell(s.owner, { customerId: null, lines: [s.hinges(1)], payments: cash(5300) });
    await sell(s.owner, { customerId: s.haryana, lines: [s.sheets(30)], ownerOk: true }); // above 1 lakh, other state
    await sell(s.owner, { customerId: s.haryana, lines: [s.hinges(2)], ownerOk: true });
    const gone = await sell(s.owner, { customerId: null, lines: [s.hinges(1)], payments: cash(5300) });
    await s.owner("cancelBill", { id: gone.id, reason: "Mistake", money: "undo" });
    const bare = await s.product({ name: "No code", opening: 5 });
    await sell(s.owner, { customerId: null, lines: [{ productId: bare.id, stockItemId: bare.items[0], qty: 1, rate: 10000 }], payments: cash(11800) });

    const r = await read((c) => gstReport(c, month));
    expect([r.b2b.length, r.b2cl.length, r.cdnr.length, r.cdnur.length, r.sales.bills, r.returns.notes]).toEqual([2, 1, 1, 0, 6, 1]);
    expect(r.b2cs.map((x) => [x.place, x.interState, x.taxable])).toEqual([["06", true, 9000], ["07", false, 14500]]);
    expect(r.docs).toMatchObject([{ total: 7, cancelled: 1 }, { total: 1, cancelled: 0 }]);
    expect(r.noHsn).toEqual(["No code"]);
    expect(r.hsn.find((h) => h.group === "B2B" && h.hsn === "4412")).toMatchObject({ uqc: "SQF", qty: 5 * 32, taxable: 5 * 32 * 11000 });
    for (const k of ["taxable", "igst", "cgst", "sgst"] as const) {
      const add = (l: { [x in typeof k]: number }[]) => l.reduce((a, x) => a + x[k], 0);
      const net = r.sales[k] - r.returns[k];
      expect(add(r.hsn)).toBe(net);
      expect(add(r.b2b) + add(r.b2cl) + add(r.b2cs) - add(r.cdnr) - add(r.cdnur)).toBe(net);
    }
    const file = await gstFile(r);
    expect(file.subarray(0, 2).toString()).toBe("PK");
    expect((await read((c) => gstReport(c, "2020-01"))).sales.bills).toBe(0);
  });
});

describe("what people see", () => {
  it("never sends cost to a worker", async () => {
    const { id: supplierId } = await s.owner("saveSupplier", { name: "Cost supplier" });
    const { id } = await s.owner("savePurchase", { requestId: uuid(), supplierId, receivedOn: today(), items: [{ stockItemId: s.hinge.items[0], qty: 1, cost: 313100 }] });
    const all = async (c: Ctx) => JSON.stringify([await q.catalogue(c), await q.product(c, s.hinge.id), await q.purchase(c, id), await q.purchases(c, {}), await q.purchasesOf(c, today()), await q.purchaseReturns(c, {}), await q.bills(c, {}), await q.suppliers(c), await q.supplierPage(c, supplierId)]);
    expect(await read(all)).toContain("3131");
    expect(await read(all, true)).not.toContain("3131");
  });

  it("shows the day's money, and carries the drawer over to the next day", async () => {
    const t = await openShop();
    const go = <T>(work: (c: Ctx) => Promise<T>) => inBusiness(t.businessId, async (tx) => work(makeCtx(tx, t.businessId, await t.load((await tx.one("select id from users where role = 'owner'")).id))));
    const y = addDays(today(), -1);
    const pay = (amount: number, paidOn: string) => t.owner("savePayments", { requestId: uuid(), direction: "in", lines: [{ customerId: t.ramesh, amount, method: "cash", paidOn }] });
    await pay(10000, y);
    await tick(t, addDays(today(), -2));
    await t.owner("closeDay", { day: addDays(today(), -2), openingCash: 0, counted: 20000 });
    await sell(t.owner, { customerId: t.ramesh, lines: [t.hinges(10)], payments: [...cash(20000), { method: "upi", amount: 10000 }] }); // 531
    const late = await pay(3000, y);
    await t.owner("cancelPayment", { id: late.payments[0].id, reason: "Mistake" });
    const d = await go((c) => q.day(c, today()));
    expect(d).toMatchObject({ sold: 53100, bills: 1, credit: 23100, start: 20000 + 13000, drawer: 50000 });
    expect(d.tabs.cash).toMatchObject({ in: 33000 + 20000, out: 3000 });
    expect(d.tabs.upi).toMatchObject({ in: 10000, out: 0 });
  });

  it("builds an account with a running balance, ages and lists dues", async () => {
    await asAdmin((tx) => tx.many("update customers set credit_limit = 900000000 where id = $1", [s.ramesh]));
    await sell(s.owner, { customerId: s.ramesh, lines: [s.hinges(2)], payments: cash(600) });
    await s.owner("savePayments", { requestId: uuid(), direction: "in", lines: [{ customerId: s.ramesh, amount: 1000, method: "upi", paidOn: today(), note: "Note here" }] });
    const a = (await read((c) => q.account(c, s.ramesh)))!;
    expect(a.rows.map((r) => r.after)).toEqual([10600, 10000, 9000]);
    expect(a.aged.b30).toBe(9000);
    expect((await read(q.dues)).find((d) => d.id === s.ramesh)?.aged.b30).toBe(9000);
    expect(a.due).toEqual({ amount: 0, late: 0, next: addDays(today(), 30) });
  });

  it("shows who has to pay today or is late, by each party's own days", async () => {
    const t = await openShop();
    const go = <T>(work: (c: Ctx) => Promise<T>) => inBusiness(t.businessId, async (tx) => work(makeCtx(tx, t.businessId, await t.load((await tx.one("select id from users where role = 'owner'")).id))));
    const shop = (defaultPaymentDays?: number) => t.owner("saveShop", { name: "Test Ply", address: "", phone: "", gstin: "", stateCode: "07", billFooter: "", defaultCreditLimit: 2500000, billPrefix: "", defaultPaymentDays });
    const party = async (name: string, days: number, more = {}) => (await t.owner("saveCustomer", { name, creditLimit: 5000000, opening: 1000, openingDate: addDays(today(), -days), ...more })).id;
    const [a, b] = [await party("Thirty", 30), await party("Twenty nine", 29)];
    await shop(10);
    await shop(); // left out: no change
    const [c, d] = [await party("Ten", 12), await party("Own days", 12, { paymentDays: 20 })];
    const due = Object.fromEntries((await go(q.dues)).map((r) => [r.id, r.due]));
    expect(due[a]).toEqual({ amount: 1000, late: 0, next: null });
    expect(due[b]).toEqual({ amount: 0, late: 0, next: addDays(today(), 1) });
    expect(due[c]).toEqual({ amount: 1000, late: 2, next: null });
    expect(due[d].amount).toBe(0);
    await expect(t.worker("saveCustomer", { name: "By worker", paymentDays: 90 })).rejects.toThrow(/Only the owner/);
  });

  it("lists a day's sales by kind, and all returns", async () => {
    const t = await openShop();
    const go = <T>(work: (c: Ctx) => Promise<T>) => inBusiness(t.businessId, async (tx) => work(makeCtx(tx, t.businessId, await t.load((await tx.one("select id from users where role = 'owner'")).id))));
    const y = addDays(today(), -1);
    await sell(t.owner, { customerId: null, lines: [t.hinges(1)], payments: cash(5300) });
    const w = await sell(t.owner, { saleType: "wholesale", customerId: t.ramesh, lines: [t.hinges(2)] });
    await sell(t.owner, { saleType: "wholesale", customerId: t.ramesh, billDate: y, lines: [t.hinges(1)] });
    expect((await go((c) => q.bills(c, { day: today() }))).rows.map((r) => r.saleType)).toEqual(["wholesale", "retail"]);
    expect((await go((c) => q.bills(c, { type: "wholesale" }))).rows.map((r) => r.day)).toEqual([today(), y]);
    expect(await go((c) => q.salesOf(c, today(), "wholesale"))).toEqual({ bills: 1, total: 10600, credit: 10600 });
    const [i] = await t.db<{ id: string }>("select id from bill_items where bill_id = $1", [w.id]);
    const r = await t.owner("returnItems", { requestId: uuid(), billId: w.id, items: [{ billItemId: i.id, qty: 1 }], restock: true, settle: "balance" });
    expect((await go((c) => q.saleReturns(c, {}))).rows).toMatchObject([{ id: r.id, number: r.number, against: w.number, total: 5300, name: "Ramesh" }]);
  });

  it("finds a bill by number, name or phone, and treats % as a letter", async () => {
    expect((await read((c) => q.bills(c, { q: "imran" }))).rows).toHaveLength(2);
    expect((await read((c) => q.bills(c, { q: "%" }))).rows).toHaveLength(0);
    expect((await read((c) => q.changes(c, { q: "cancelled bill" })))[0].summary).toMatch(/Mistake/);
  });

  it("makes a PDF of each paper, also for a very long bill", async () => {
    const long = await sell(s.owner, { customerId: s.haryana, lines: Array.from({ length: 60 }, () => s.hinges(1)), ownerOk: true });
    const driver = await s.owner("saveDriver", { name: "Raju", phone: "9810000099", vehicle: "DL1LX4521" });
    const plain = await sell(s.owner, { saleType: "wholesale", customerId: s.haryana, lines: [s.hinges(1)], gst: { mode: "none" }, note: "Call first", delivery: { date: today(), at: "Site 4", driverId: driver.id, vehicle: "DL1LX4521" }, ownerOk: true });
    await read(async (c) => {
      const shop = await q.shop(c), a = (await q.account(c, s.ramesh))!;
      const [n] = await c.tx.many("select id from credit_notes limit 1"), [p] = await c.tx.many("select id from payments where not at_sale limit 1");
      for (const f of [billPdf(shop, (await q.bill(c, long.id))!), billPdf(shop, (await q.bill(c, plain.id))!), creditNotePdf(shop, (await q.creditNote(c, n.id))!), receiptPdf(shop, (await q.payment(c, p.id))!), statementPdf(shop, a, "2026-01-01", today())])
        expect((await f).subarray(0, 5).toString()).toBe("%PDF-");
    });
  });
});

describe("the Stock page, a part at a time", () => {
  it("gives every item once, finds items further down, and never another shop's", async () => {
    const mine = await openShop(), other = await openShop(), as = reader(mine);
    await other.product({ name: "Secret board", opening: 5 });
    await asAdmin((tx) => tx.many(`with p as (insert into products (business_id, name, unit, word, rate, gst_bp, category)
      select $1, 'Handle ' || lpad(n::text, 3, '0'), 'each', 'piece', 1000, 1800, case when n % 2 = 0 then 'Handles' else '' end from generate_series(1, 120) n returning id)
      insert into stock_items (business_id, product_id) select $1, id from p`, [mine.businessId]));
    const names: string[] = [];
    for (let more = true, from = 0; more; from = names.length) {
      const part = await as((c) => q.stockPart(c, { from }));
      expect(part.rows.length).toBeLessThanOrEqual(50);
      names.push(...part.rows.map((r) => r.name));
      more = part.more;
    }
    expect(names).toHaveLength(122);
    expect(new Set(names).size).toBe(122);
    expect(names).not.toContain("Secret board");
    expect((await as((c) => q.stockPart(c, { q: "handle 119" }))).rows[0].name).toBe("Handle 119");
    expect((await as((c) => q.stockPart(c, { q: "secret board" }))).rows).toEqual([]);
    const kind = await as((c) => q.stockPart(c, { kind: "Handles", from: 50 }));
    expect([kind.rows.length, kind.more]).toEqual([10, false]);
    const low = await as((c) => q.stockPart(c, { low: true }));
    expect(low.rows.map((r) => r.name)).toEqual([]);
    const cut = await as((c) => q.stockPart(c, { q: "handle", kind: "Handles", from: 50 }));
    expect([cut.rows.length, cut.more]).toEqual([10, false]);
  });
  it("shows what runs low", async () => {
    const mine = await openShop(), as = reader(mine);
    await mine.product({ name: "Glue", sizes: [{ opening: 2, lowLevel: 5 }] });
    expect((await as((c) => q.stockPart(c, { low: true }))).rows.map((r) => r.name)).toEqual(["Glue"]);
  });
});
