import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { addDays, fullDay, today } from "@/lib/dates";
import { gstFile, gstReport } from "@/server/gst";
import { billPdf, creditNotePdf } from "@/server/pdf";
import * as q from "@/server/queries";
import { asAdmin, booksAreRight, oldBill, openShop, OWNER_PIN, reader, sell, uuid, written, type Shop } from "./shop";

let s: Shop;
beforeAll(async () => void (s = await openShop()));
afterEach(async () => expect(await booksAreRight()).toEqual([]));

const cash = (amount: number) => [{ method: "cash" as const, amount }];
const party = async (more = {}, t = s) => (await t.owner("saveCustomer", { name: `Party ${uuid().slice(0, 6)}`, creditLimit: 5000000, ...more })).id;
const row = async (id: string) => (await s.db<Record<string, unknown>>("select * from bills where id = $1", [id]))[0];
const items = (billId: string) => s.db<{ id: string }>("select id from bill_items where bill_id = $1 order by line_no", [billId]);
const paid = (customerId: string, amount: number, paidOn = today(), more = {}) => s.owner("savePayments", { requestId: uuid(), direction: "in", lines: [{ customerId, amount, method: "cash", paidOn, ...more }] });
/** The same bill for whoever takes the goods, without the money. */
const goodsOnly = async (id: string) => written(() => reader(s)(async (c) => billPdf(await q.shop(c), (await q.bill(c, id))!, { rate: false })));
const paper = async (id: string, t = s) => written(() => reader(t)(async (c) => billPdf(await q.shop(c), (await q.bill(c, id))!)));

describe("freight and another charge", () => {
  it("are added after GST, go on credit, and are written in the history", async () => {
    const id = await party();
    const b = await sell(s.worker, { customerId: id, lines: [s.hinges(10)], freight: 25025, other: { amount: 10000, what: " Loading " }, payments: cash(8100) }); // 531 + 250.25 + 100
    expect(b).toMatchObject({ total: 88100, paid: 8100, credit: 80000 });
    expect(await row(b.id)).toMatchObject({ freight: 25025, other_charge: 10000, other_charge_for: "Loading", taxable: 45000, cgst: 4050, sgst: 4050, igst: 0, round_off: -25, discount_bp: 0 });
    expect(await s.owes(id)).toBe(80000);
    expect((await s.db<{ summary: string }>("select summary from change_log where subject_id = $1", [b.id]))[0].summary).toMatch(/freight ₹250.25, Loading ₹100/);
  });

  it("have no GST on them, whatever the bill's GST is", async () => {
    const go = async (gst: { mode: "percent" | "amount" | "none"; value?: number }, customerId = s.ramesh) => {
      const b = await row((await sell(s.owner, { customerId, lines: [s.hinges(10)], freight: 100000, gst })).id);
      return [b.cgst, b.sgst, b.igst, b.total];
    };
    expect(await go({ mode: "none" })).toEqual([0, 0, 0, 145000]);
    expect(await go({ mode: "percent", value: 500 })).toEqual([1125, 1125, 0, 147300]); // 1,472.50, halves up
    expect(await go({ mode: "percent", value: 500 }, s.haryana)).toEqual([0, 0, 2250, 147300]);
    await expect(go({ mode: "amount", value: 45001 })).rejects.toThrow(/more than the goods/); // freight is not goods
  });

  it("refuses a charge without a name, below 0, in parts of a paisa or far too large", async () => {
    const n = (await s.db("select 1 from bills")).length;
    const go = (more: object) => sell(s.owner, { customerId: s.ramesh, lines: [s.hinges(1)], ...more });
    await expect(go({ other: { amount: 100 } })).rejects.toMatchObject({ code: "charge", message: "Write what the other charge is for" });
    await expect(go({ other: { amount: 100, what: "   " } })).rejects.toThrow(/what the other charge is for/);
    await expect(go({ other: { amount: 100, what: "x".repeat(41) } })).rejects.toThrow(/at most 40/);
    for (const amount of [-1, 1.5, 1e12, NaN, "5"]) {
      await expect(go({ freight: amount }), `freight ${amount}`).rejects.toThrow();
      await expect(go({ other: { amount, what: "Loading" } }), `other ${amount}`).rejects.toThrow();
    }
    expect(await s.db("select 1 from bills")).toHaveLength(n);
    expect((await row((await go({ other: { amount: 0, what: "Nothing" } })).id)).other_charge_for).toBe(""); // a name with no amount is not kept
  });

  it("are paid by a walk-in like the rest, with change from cash only", async () => {
    const bill = { customerId: null, lines: [s.hinges(1)], freight: 4700 }; // 53 + 47
    await expect(sell(s.worker, { ...bill, payments: cash(5300) })).rejects.toThrow(/₹47 is not paid/);
    await expect(sell(s.worker, { ...bill, payments: [{ method: "upi", amount: 10001 }] })).rejects.toThrow(/more than the bill/);
    expect(await sell(s.worker, { ...bill, payments: cash(15000) })).toMatchObject({ total: 10000, paid: 10000, change: 5000 });
  });

  it("save once for the same request, even at once", async () => {
    const id = await party(), bill = { requestId: uuid(), customerId: id, lines: [s.hinges(1)], freight: 4700 };
    const all = await Promise.all([1, 2, 3].map(() => sell(s.worker, bill)));
    expect(new Set(all.map((b) => b.id)).size).toBe(1);
    expect(await s.owes(id)).toBe(10000);
  });

  it("count for the party's credit limit and the worker's own", async () => {
    const id = await party({ creditLimit: 10000 }), bill = { requestId: uuid(), customerId: id, lines: [s.hinges(1)] }; // 53
    expect((await s.worker("saveBill", { ...bill, freight: 4701, other: { amount: 99, what: "Loading" } })).needsOk![0]).toMatch(/would owe ₹101. The credit limit is ₹100/);
    expect((await s.owner("saveBill", { ...bill, freight: 4800 })).needsOk).toBeTruthy();
    expect((await s.worker("saveBill", { ...bill, freight: 4700 })).saved).toBeTruthy();
    const { id: w } = await s.owner("saveWorker", { name: "Small limit", pin: "4323", maxDiscountBp: 0, maxCreditPerBill: 6000 });
    const boy = s.as(await s.load(w)), other = { customerId: s.ramesh, lines: [s.hinges(1)] };
    expect((await boy("saveBill", { ...other, requestId: uuid(), freight: 800 })).needsOk![0]).toMatch(/₹61 goes on credit/);
    expect((await boy("saveBill", { ...other, requestId: uuid(), freight: 700 })).saved).toBeTruthy();
  });

  it("do not hide a low price from the worker's limit", async () => {
    expect((await s.worker("saveBill", { requestId: uuid(), customerId: s.ramesh, lines: [s.hinges(10, { rate: 3600 })], freight: 900000 })).needsOk![0]).toMatch(/20% below normal/);
  });

  it("make an old OK worthless when they change", async () => {
    const id = await party({ creditLimit: 10000 }), bill = { requestId: uuid(), customerId: id, lines: [s.hinges(4)], freight: 5000, other: { amount: 1000, what: "Loading" } }; // 212 + 60
    const ask = async (b = bill) => {
      const a = await s.worker("askOwner", { bill: b, held: { label: "x", total: 0, draft: {} } });
      await s.owner("decideApproval", { id: a.id, allow: true });
      return a.id;
    };
    const approvalId = await ask(), save = (more: object) => s.worker("saveBill", { ...bill, approvalId, ...more });
    expect(await s.db("select total from approvals where id = $1", [approvalId])).toEqual([{ total: 27200 }]);
    for (const more of [{ freight: 5001 }, { freight: 0 }, { other: { amount: 2000, what: "Loading" } }, { freight: 1000, other: { amount: 5000, what: "Loading" } }, { freight: 0, other: { amount: 0, what: "" } }])
      expect((await save(more)).needsOk, JSON.stringify(more)).toBeTruthy();
    expect((await save({})).saved).toBeTruthy();
    // And added after an OK for a bill without them
    const plain = { ...bill, requestId: uuid(), freight: 0, other: { amount: 0, what: "" } }, second = await ask(plain);
    expect((await s.worker("saveBill", { ...plain, freight: 100, payments: cash(100), approvalId: second })).needsOk).toBeTruthy();
    expect((await s.worker("saveBill", { ...plain, approvalId: second })).saved).toBeTruthy();
  });

  it("do not count towards the ₹50,000 that needs a name and address", async () => {
    await sell(s.owner, { customerId: null, lines: [s.hinges(1)], freight: 6000000, payments: cash(6005300) });
  });

  it("are not given back with the goods, in parts or all at once", async () => {
    const id = await party(), b = await sell(s.owner, { customerId: id, lines: [s.hinges(7), s.sheets(3, { rate: 10333 })], freight: 40000, other: { amount: 15000, what: "Loading" }, ownerOk: true });
    const [h, p] = await items(b.id), goods = b.total - 55000;
    const back = (list: [string, number][], more = {}) => s.owner("returnItems", { requestId: uuid(), billId: b.id, restock: true, settle: "balance", items: list.map(([billItemId, qty]) => ({ billItemId, qty })), ...more });
    const one = await back([[h.id, 3]]), two = await back([[p.id, 2], [h.id, 1]]), three = await back([[p.id, 1], [h.id, 3]]);
    expect(one.total).toBe(15900);
    expect(one.total + two.total + three.total).toBe(goods);
    expect(await s.owes(id)).toBe(55000);
    await expect(back([[h.id, 1]])).rejects.toThrow(/Only 0/);
    await expect(s.owner("cancelBill", { id: b.id, reason: "Wrong", money: "undo" })).rejects.toThrow(/returned/);
    const text = await written(() => reader(s)(async (c) => creditNotePdf(await q.shop(c), (await q.creditNote(c, three.id))!)));
    expect(text.all).not.toMatch(/Freight|Loading/);
    // To give it back, the owner changes the balance
    await s.owner("changeBalance", { requestId: uuid(), customerId: id, amount: -55000, day: today(), reason: "Freight given back" });
    expect(await s.owes(id)).toBe(0);
  });

  it("stay with the shop when a walk-in brings everything back for money", async () => {
    const b = await sell(s.worker, { customerId: null, lines: [s.hinges(2)], freight: 5000, payments: cash(15600) });
    const [i] = await items(b.id);
    const r = await s.worker("returnItems", { requestId: uuid(), billId: b.id, restock: true, settle: "refund", ownerPin: OWNER_PIN, items: [{ billItemId: i.id, qty: 2 }] });
    expect(r.total).toBe(10600);
    expect(await s.db("select direction, amount from payments where bill_id = $1 order by direction", [b.id])).toEqual([{ direction: "in", amount: 15600 }, { direction: "out", amount: 10600 }]);
  });

  it("with paise in them, a full return stays within the rounding of the goods", async () => {
    for (const freight of [1, 49, 50, 51, 99, 5050]) {
      const b = await sell(s.owner, { customerId: s.ramesh, lines: [s.hinges(1)], freight, ownerOk: true }), [i] = await items(b.id); // goods 53.10
      const r = await s.owner("returnItems", { requestId: uuid(), billId: b.id, restock: true, settle: "balance", items: [{ billItemId: i.id, qty: 1 }] });
      expect(Math.abs(r.total - 5310), `freight ${freight}`).toBeLessThanOrEqual(50);
    }
  });

  it("lets a free item come back when the freight has paise", async () => {
    const id = await party(), b = await sell(s.owner, { customerId: id, lines: [s.hinges(1, { rate: 0 })], freight: 10030, ownerOk: true }), [i] = await items(b.id);
    expect(b.total).toBe(10000);
    const r = await s.owner("returnItems", { requestId: uuid(), billId: b.id, restock: true, settle: "balance", items: [{ billItemId: i.id, qty: 1 }] });
    expect(r.total).toBe(0);
    expect(await s.owes(id)).toBe(10000);
  });

  it("are undone with a cancelled bill, and its money too", async () => {
    const id = await party(), day = () => reader(s)((c) => q.day(c, today())), before = await day();
    const bill = { customerId: id, lines: [s.hinges(1)], freight: 4700, other: { amount: 1000, what: "Loading" }, payments: cash(6000) };
    const b = await sell(s.owner, bill);
    expect(await day()).toMatchObject({ sold: before.sold + 11000, saleCash: before.saleCash + 6000, drawer: before.drawer + 6000 });
    await s.owner("cancelBill", { id: b.id, reason: "Wrong item", money: "undo" });
    expect(await s.owes(id)).toBe(0);
    expect(await day()).toMatchObject({ sold: before.sold, drawer: before.drawer });
    await s.owner("cancelBill", { id: (await sell(s.owner, bill)).id, reason: "Wrong item", money: "keep" });
    expect(await s.owes(id)).toBe(-6000);
  });

  it("are shown apart in the GST file, and never in the taxable value", async () => {
    const t = await openShop(), month = today().slice(0, 7);
    const reg = await party({ name: "Imran Furniture", gstin: "07AAPFU0939F1ZX" }, t);
    const a = await sell(t.owner, { customerId: reg, lines: [t.hinges(10)], freight: 20000, other: { amount: 5000, what: "Loading" } });
    await sell(t.owner, { customerId: null, lines: [t.hinges(10), t.sheets(1)], freight: 1000, payments: cash(1000000) }); // two lines, its freight counts once
    const gone = await sell(t.owner, { customerId: null, lines: [t.hinges(1)], freight: 70000, payments: cash(1000000) });
    await t.owner("cancelBill", { id: gone.id, reason: "Mistake", money: "undo" });
    const [i] = await t.db<{ id: string }>("select id from bill_items where bill_id = $1", [a.id]);
    await t.owner("returnItems", { requestId: uuid(), billId: a.id, restock: true, settle: "balance", items: [{ billItemId: i.id, qty: 10 }] });
    const r = await reader(t)((c) => gstReport(c, month));
    expect(r.sales).toMatchObject({ bills: 2, charges: 26000, taxable: 45000 + 45000 + 352000 });
    expect(r.returns).toMatchObject({ notes: 1, total: 53100, taxable: 45000 });
    expect(r.b2b[0]).toMatchObject({ total: 78100, taxable: 45000 });
    expect(r.b2b[0].taxable + r.b2cs.reduce((x, l) => x + l.taxable, 0)).toBe(r.sales.taxable);
    expect((await gstFile(r)).subarray(0, 2).toString()).toBe("PK");
    expect((await reader(t)((c) => gstReport(c, "2020-01"))).sales.charges).toBe(0);
  });

  it("print between the GST and the total, and a long name does not run into the next line", async () => {
    const b = await sell(s.owner, { customerId: s.ramesh, lines: [s.hinges(10)], freight: 25025, other: { amount: 10000, what: "Loading" }, ownerOk: true });
    const { all } = await paper(b.id);
    expect(all).toMatch(/SGST\n40.50\nFreight\n250.25\nLoading\n100.00\nRounding\n-0.25\nTotal\n₹881/);
    expect((await paper((await sell(s.owner, { customerId: s.ramesh, lines: [s.hinges(1)], ownerOk: true })).id)).all).not.toMatch(/Freight/);
    const what = "Loading, unloading and carrying upstairs", long = await paper((await sell(s.owner, { customerId: s.ramesh, lines: [s.hinges(10)], freight: 25025, other: { amount: 10000, what }, ownerOk: true })).id);
    const label = long.lines.find((l) => l.text === what)!, next = long.lines.find((l) => l.text === "Rounding")!;
    expect(label.end, "the name ends above the next line").toBeLessThanOrEqual(next.y + 4); // a line of text is a little taller than its letters
  });
});

describe("the balance on a bill", () => {
  const kept = async (id: string) => { const b = await row(id); return [b.balance_before, b.last_paid, b.last_paid_on]; };

  it("is what they owed before it, with their last payment, and stays as it was", async () => {
    const id = await party({ opening: 20000, openingDate: addDays(today(), -9) });
    const first = await sell(s.worker, { customerId: id, lines: [s.hinges(1)], payments: cash(300) });
    expect(await kept(first.id)).toEqual([20000, null, null]); // the money with this bill is not the last payment
    const second = await sell(s.worker, { customerId: id, lines: [s.hinges(1)] });
    expect(await kept(second.id)).toEqual([25000, 300, today()]); // but it is for the next one
    await paid(id, 1000, addDays(today(), -1));
    await paid(id, 7000);
    const third = await sell(s.worker, { customerId: id, lines: [s.hinges(1)], freight: 4700 });
    expect(await kept(third.id)).toEqual([22300, 7300, today()]); // one day's money together
    await paid(id, 5000);
    expect(await kept(third.id)).toEqual([22300, 7300, today()]);
    const { all } = await paper(third.id);
    expect(all).toMatch(/Balance before this bill\nAdded by this bill\nBalance after this bill\nLast payment\n223.00\n100.00\n323.00\n73.00\n/);
    expect(all).toContain(`on ${fullDay(today())}`);
    expect((await paper(first.id)).all).toMatch(/200.00\n50.00\n250.00\nNone yet/);
  });

  it("takes a payment to a supplier as the last payment, but not a cancelled one, money given back or a changed balance", async () => {
    const id = await party({ opening: 50000 }), { id: supplierId } = await s.owner("saveSupplier", { name: "Last payment supplier" });
    const next = async () => kept((await sell(s.owner, { customerId: id, lines: [s.hinges(1)] })).id);
    await paid(id, 1000, addDays(today(), -5));
    const { id: direct } = await s.owner("saveDirect", { requestId: uuid(), customerId: id, supplierId, amount: 2000, day: addDays(today(), -2) });
    await s.owner("changeBalance", { requestId: uuid(), customerId: id, amount: -500, day: today(), reason: "Small difference" });
    await s.owner("savePayments", { requestId: uuid(), direction: "out", lines: [{ customerId: id, amount: 100, method: "cash", paidOn: today() }] });
    expect(await next()).toEqual([46600, 2000, addDays(today(), -2)]);
    await s.owner("cancelAdjustment", { id: direct, reason: "Wrong person" });
    const { payments: [p] } = await paid(id, 9000);
    await s.owner("cancelPayment", { id: p.id, reason: "Cheque bounced" });
    expect(await next()).toEqual([48600 + 5300, 1000, addDays(today(), -5)]);
  });

  it("prints an advance the right way round", async () => {
    const id = await party({ opening: -50000 });
    const some = await sell(s.owner, { customerId: id, lines: [s.hinges(1)] }), all = await paper(some.id);
    expect(await kept(some.id)).toEqual([-50000, null, null]);
    expect(all.all).toMatch(/500.00 advance\n53.00\n447.00 advance\nNone yet/);
    const over = await sell(s.owner, { customerId: id, lines: [s.hinges(10)] });
    expect((await paper(over.id)).all).toMatch(/447.00 advance\n531.00\n84.00\n/);
  });

  it("is not printed for a walk-in, a cancelled bill, someone who owes nothing, or an old bill", async () => {
    const id = await party(), none = /Balance before/;
    const clean = await sell(s.owner, { customerId: id, lines: [s.hinges(1)], payments: cash(5300) });
    expect(await kept(clean.id)).toEqual([0, null, null]);
    expect((await paper(clean.id)).all).not.toMatch(none);
    const walk = await sell(s.owner, { customerId: null, lines: [s.hinges(1)], payments: cash(5300) });
    expect(await kept(walk.id)).toEqual([null, null, null]);
    expect((await paper(walk.id)).all).not.toMatch(none);
    const gone = await sell(s.owner, { customerId: id, lines: [s.hinges(1)] });
    expect((await paper(gone.id)).all).toMatch(none);
    await s.owner("cancelBill", { id: gone.id, reason: "Wrong item", money: "undo" });
    expect((await paper(gone.id)).all).not.toMatch(none);
  });

  it("fits on a bill of several pages", async () => {
    await s.owner("correctStock", { stockItemId: s.hinge.items[0], counted: 5000, reason: "Miscounted" });
    for (const n of [18, 22, 26, 30, 60]) {
      const b = await sell(s.owner, { customerId: s.ramesh, lines: Array.from({ length: n }, () => s.hinges(1)), freight: 100, other: { amount: 100, what: "Loading" }, ownerOk: true });
      const { lines, all } = await paper(b.id);
      expect(all).toMatch(/Balance after this bill/);
      for (const l of lines) if (!/, page \d+ of/.test(l.text)) expect(l.end, `${n} lines: ${l.text}`).toBeLessThan(842);
    }
  });
});

describe("the last price", () => {
  const prices = (id: string, t = s) => reader(t)((c) => q.lastPrices(c, id));

  it("is the latest by bill date for each item, for that party only", async () => {
    const [id, other] = [await party(), await party()], at = (rate: number, more = {}, who = id) => sell(s.owner, { customerId: who, lines: [s.hinges(1, { rate })], ownerOk: true, ...more });
    expect(await prices(id)).toEqual({});
    await at(4000);
    await at(4100, { billDate: addDays(today(), -3) }); // typed in later, but older
    expect(await prices(id)).toEqual({ [s.hinge.id]: { rate: 4000, day: today() } });
    const gone = await at(4200);
    expect((await prices(id))[s.hinge.id].rate).toBe(4200);
    await s.owner("cancelBill", { id: gone.id, reason: "Wrong price", money: "undo" });
    expect((await prices(id))[s.hinge.id].rate).toBe(4000);
    await at(3000, {}, other);
    // The size does not matter, and freight does not either. On one bill the last line counts
    await sell(s.owner, { customerId: id, ownerOk: true, freight: 99900, lines: [s.sheets(1, { rate: 10500 }), { productId: s.ply.id, stockItemId: s.ply.items[0], length: 4, width: 2, stockQty: 1, qty: 1, rate: 10900 }] });
    expect(await prices(id)).toEqual({ [s.hinge.id]: { rate: 4000, day: today() }, [s.ply.id]: { rate: 10900, day: today() } });
    expect((await prices(other))[s.hinge.id].rate).toBe(3000);
    expect(await reader(s)((c) => q.lastPrices(c, id), s.workerId)).toEqual(await prices(id)); // a worker sees it too
  });

  it("shows nothing of another shop", async () => {
    const id = await party(), t = await openShop();
    await sell(s.owner, { customerId: id, lines: [s.hinges(1)] });
    expect(await prices(id, t)).toEqual({});
    expect(await prices(uuid())).toEqual({});
  });
});

describe("a bill from the old records", () => {
  const work = <T>(go: (tx: Parameters<Parameters<typeof asAdmin>[0]>[0]) => Promise<T>) => asAdmin(async (tx) => { await tx.many("begin"); const r = await go(tx); await tx.many("commit"); return r; });

  it("still opens, prints and counts for the last price, with its discount taken off", async () => {
    const t = await openShop(), id = await party({}, t);
    const old = await work((tx) => oldBill(tx, t, { customerId: id, number: "OLD/1", fy: "old", seq: 1, day: "2025-02-03", qty: 10, rate: 5000, off: 5000 }));
    const b = (await reader(t)((c) => q.bill(c, old.id)))!;
    expect(b).toMatchObject({ number: "OLD/1", freight: 0, otherCharge: 0, otherChargeFor: "", balanceBefore: null, lastPaid: null, lastPaidOn: null, total: 53100, credit: 53100 });
    const { all } = await paper(old.id, t);
    expect(all).toContain("OLD/1");
    expect(all).toContain("₹531");
    expect(all).not.toMatch(/Balance before|Freight/);
    expect(await reader(t)((c) => q.lastPrices(c, id))).toEqual({ [t.hinge.id]: { rate: 4500, day: "2025-02-03" } });
    // A new bill for the same party does not take it for a payment, and gets its own number
    const now = await sell(t.owner, { customerId: id, lines: [t.hinges(1)] });
    expect(now.number).toMatch(/^\d\d-\d\d\/1$/);
    expect((await reader(t)((c) => q.lastPrices(c, id)))[t.hinge.id]).toEqual({ rate: 4500, day: today() });
    expect((await reader(t)((c) => gstReport(c, "2025-02"))).sales).toMatchObject({ bills: 1, charges: 0 });
  });
});

describe("printing with and without rate", () => {
  it("shows the driver on both, and no money at all without rate", async () => {
    const driver = await s.owner("saveDriver", { name: "Raju", phone: "9810000099", vehicle: "DL1LX4521" });
    const b = await sell(s.worker, { customerId: await party(), lines: [s.hinges(10)], freight: 25000, other: { amount: 10000, what: "Loading" }, note: "Call first", payments: cash(8100), delivery: { date: today(), at: "Site 4", driverId: driver.id, vehicle: "DL1LX4521" } });
    const full = (await paper(b.id)).all, goods = (await goodsOnly(b.id)).all;
    for (const text of [b.number, "Raju", "Phone 98100 00099", "Vehicle DL1LX4521", "Deliver at: Site 4", "Remarks: Call first", "SS hinge", "10 pieces"]) {
      expect(full).toContain(text);
      expect(goods).toContain(text);
    }
    for (const text of ["Rate", "Taxable value", "CGST", "Freight", "Loading", "Total", "₹881", "Cash ₹81", "On credit", "Balance before this bill"]) {
      expect(full).toContain(text);
      expect(goods).not.toContain(text);
    }
    expect(goods).not.toMatch(/₹|\d\.\d\d|Rupees|GST %|18%|TAX INVOICE/);
  });

  it("leaves the driver out when there is none", async () => {
    const b = await sell(s.worker, { customerId: null, lines: [s.hinges(1)], payments: cash(5300) });
    expect((await paper(b.id)).all).not.toContain("Driver");
    expect((await goodsOnly(b.id)).all).not.toContain("Driver");
  });
});
