import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { fyOf, today, addDays } from "@/lib/dates";
import { asAdmin, booksAreRight, openShop, OWNER_PIN, sell, uuid, type Shop } from "./shop";

let s: Shop;
beforeAll(async () => void (s = await openShop()));
afterEach(async () => expect(await booksAreRight()).toEqual([]));

const FULL = 32 * 11000 * 1.18; // one 8x4 sheet with tax, in paise: 4153.60

describe("saving a bill", () => {
  it("moves stock, money and balance together", async () => {
    const before = await s.owes(s.ramesh);
    const b = await sell(s.worker, { customerId: s.ramesh, lines: [s.sheets(6), s.hinges(12)], payments: [{ method: "upi", amount: 1000000 }] });
    // 6 x 3520 + 540 = 21660, tax 3898.80, total 25558.80 -> 25559
    expect([b.total, b.paid, b.credit]).toEqual([2555900, 1000000, 1555900]);
    expect(await s.stock(s.ply.items[0])).toBe(34);
    expect(await s.stock(s.hinge.items[0])).toBe(88);
    expect(await s.owes(s.ramesh)).toBe(before + 1555900);
  });

  it("gives the same bill back when Save is pressed twice, even at once", async () => {
    const requestId = uuid(), left = await s.stock(s.hinge.items[0]);
    const bill = { requestId, customerId: null, lines: [s.hinges(2)], payments: [{ method: "cash" as const, amount: 10600 }] };
    const all = await Promise.all([1, 2, 3].map(() => sell(s.worker, bill)));
    expect(new Set(all.map((x) => x.id)).size).toBe(1);
    expect(await s.stock(s.hinge.items[0])).toBe(left - 2);
  });

  it("keeps numbers in order with no gap when saves fail or run at once", async () => {
    const nums = async () => (await s.db<{ seq: number }>("select seq from bills order by seq")).map((b) => b.seq);
    const n = (await nums()).length;
    const cash = [{ method: "cash" as const, amount: 100000 }];
    const good = () => sell(s.owner, { customerId: null, lines: [s.hinges(1)], payments: cash });
    const bad = () => sell(s.owner, { customerId: null, lines: [s.hinges(1)], payments: [] }).catch(() => null);
    const badLate = () => sell(s.owner, { customerId: null, lines: [s.hinges(1)], payments: cash, copiedFrom: uuid() }).catch(() => null); // fails after the number is taken
    await Promise.all([good(), bad(), good(), badLate(), good(), badLate(), good()]);
    expect(await nums()).toEqual(Array.from({ length: n + 4 }, (_, i) => i + 1));
    const last = (await s.db<{ number: string }>("select number from bills order by seq desc limit 1"))[0].number;
    expect(last).toBe(`${fyOf(today())}/${n + 4}`);
  });

  it("does not record change given back as money received", async () => {
    const b = await sell(s.worker, { customerId: null, lines: [s.hinges(1)], payments: [{ method: "cash", amount: 10000 }] });
    expect([b.total, b.paid, b.change]).toEqual([5300, 5300, 4700]);
    await expect(sell(s.worker, { customerId: null, lines: [s.hinges(1)], payments: [{ method: "upi", amount: 10000 }] })).rejects.toThrow(/more than the bill/);
  });

  it("refuses credit for a walk-in, and a big bill without name and address", async () => {
    await expect(sell(s.owner, { customerId: null, lines: [s.hinges(1)] })).rejects.toThrow(/Choose a customer/);
    const big = { customerId: null, lines: [s.sheets(15)], payments: [{ method: "bank" as const, amount: Math.round(15 * FULL / 100) * 100 }] };
    await expect(sell(s.owner, big)).rejects.toThrow(/name and address/);
    await sell(s.owner, { ...big, buyer: { name: "Anil", address: "Rohini" } });
  });

  it("uses IGST for a customer in another state, unless the goods stay here", async () => {
    const away = await sell(s.owner, { customerId: s.haryana, lines: [s.hinges(10)] });
    const here = await sell(s.owner, { customerId: s.haryana, lines: [s.hinges(10)], placeState: "07" });
    const tax = async (id: string) => (await s.db("select cgst, sgst, igst, inter_state from bills where id = $1", [id]))[0];
    expect(await tax(away.id)).toEqual({ cgst: 0, sgst: 0, igst: 8100, inter_state: true });
    expect(await tax(here.id)).toEqual({ cgst: 4050, sgst: 4050, igst: 0, inter_state: false });
    await expect(sell(s.owner, { customerId: s.haryana, lines: [s.hinges(1)], placeState: "27" })).rejects.toThrow(/state/);
  });

  it("does not change an old bill when the price changes", async () => {
    const p = await s.product({ name: "Lock", rate: 85000, opening: 5 });
    const b = await sell(s.owner, { customerId: s.ramesh, lines: [{ productId: p.id, stockItemId: p.items[0], qty: 1, rate: 85000 }] });
    await s.owner("saveProduct", { id: p.id, name: "Lock new", unit: "each", word: "set", rate: 99000, gstBp: 500, sizes: [{ id: p.items[0] }] });
    expect((await s.db("select name, rate, gst_bp from bill_items where bill_id = $1", [b.id]))[0]).toEqual({ name: "Lock", rate: 85000, gst_bp: 1800 });
  });

  it("takes full sheets for a cut size, and nothing for a made-to-order one", async () => {
    const left = await s.stock(s.ply.items[0]);
    const cut = { productId: s.ply.id, stockItemId: s.ply.items[0], length: 4, width: 2, qty: 3, rate: 11000 };
    await expect(sell(s.owner, { customerId: s.ramesh, lines: [cut] })).rejects.toThrow(/marked/);
    await expect(sell(s.owner, { customerId: s.ramesh, lines: [{ ...cut, qty: 5, stockQty: 1 }] })).rejects.toThrow(/marked/);
    await sell(s.owner, { customerId: s.ramesh, lines: [{ ...cut, stockQty: 1 }] });
    expect(await s.stock(s.ply.items[0])).toBe(left - 1);
    await sell(s.owner, { customerId: s.ramesh, lines: [{ ...cut, stockItemId: null }] });
    expect(await s.stock(s.ply.items[0])).toBe(left - 1);
  });
});

describe("two workers at once", () => {
  it("does not sell the same last sheets twice", async () => {
    const p = await s.product({ name: "Last sheets", opening: 5 });
    const bill = () => s.worker("saveBill", { requestId: uuid(), customerId: s.ramesh, lines: [{ productId: p.id, stockItemId: p.items[0], qty: 4, rate: 10000 }] });
    const r = await Promise.all([bill(), bill()]);
    expect(r.filter((x) => x.saved)).toHaveLength(1);
    expect(r.find((x) => x.needsOk)!.needsOk![0]).toMatch(/Only 1 piece of Last sheets/);
    expect(await s.stock(p.items[0])).toBe(1);
  });
  it("adds up the same item on two lines", async () => {
    const p = await s.product({ name: "Two lines", opening: 5 });
    const l = { productId: p.id, stockItemId: p.items[0], qty: 3, rate: 10000 };
    expect((await s.worker("saveBill", { requestId: uuid(), customerId: s.ramesh, lines: [l, l] })).needsOk).toHaveLength(1);
  });
});

describe("limits and the owner's OK", () => {
  const at = (rate: number) => ({ requestId: uuid(), customerId: null, lines: [s.hinges(10, { rate })], payments: [{ method: "cash" as const, amount: 100000 }] });

  it("stops a worker who goes too far below the normal price", async () => {
    expect((await s.worker("saveBill", at(4275))).saved).toBeTruthy(); // exactly 5%
    expect((await s.worker("saveBill", at(4274))).needsOk![0]).toMatch(/below normal. Suresh's limit is 5%/);
    expect((await s.owner("saveBill", at(2500))).saved).toBeTruthy();
  });
  it("takes no discount any more, not even from the owner", async () => {
    await expect(s.owner("saveBill", { ...at(4500), billDiscount: 100 })).rejects.toThrow(/no longer given/);
    await expect(s.owner("saveBill", { ...at(4500), lines: [s.hinges(1, { discount: 100 })] })).rejects.toThrow(/no longer given/);
  });

  it("accepts the owner's PIN, records who agreed, and locks after five wrong tries", async () => {
    await expect(s.worker("saveBill", { ...at(3600), ownerPin: "0000" })).rejects.toThrow(/not the owner's PIN/);
    const r = await s.worker("saveBill", { ...at(3600), ownerPin: OWNER_PIN });
    const [b] = await s.db<{ name: string; approved_for: string }>("select b.approved_for, u.name from bills b join users u on u.id = b.approved_by where b.id = $1", [r.saved!.id]);
    expect(b.name).toBe("Dad");
    expect(b.approved_for).toMatch(/20%/);
    for (let i = 0; i < 4; i++) await s.worker("saveBill", { ...at(3600), ownerPin: "0000" }).catch(() => {});
    await expect(s.worker("saveBill", { ...at(3600), ownerPin: OWNER_PIN })).rejects.toThrow(/Too many/);
    await asAdmin((tx) => tx.many("update users set locked_until = null"));
  });

  it("stops a worker over their own credit limit for one bill", async () => {
    const { id } = await s.owner("saveWorker", { name: "New boy", pin: "4321", maxDiscountBp: 0, maxCreditPerBill: 5000 });
    const boy = s.as(await s.load(id));
    expect((await boy("saveBill", { requestId: uuid(), customerId: s.ramesh, lines: [s.hinges(1)] })).needsOk![0]).toMatch(/limit for one bill/);
  });

  it("lets the owner allow it from Today, for that exact bill, once", async () => {
    const bill = at(3600);
    const ask = await s.worker("askOwner", { bill, held: { label: "Walk-in", total: 0, draft: {} } });
    const save = (more = {}) => s.worker("saveBill", { ...bill, approvalId: ask.id, heldId: ask.heldId, ...more });
    expect((await save()).needsOk).toBeTruthy(); // not answered yet
    await expect(s.worker("decideApproval", { id: ask.id, allow: true })).rejects.toThrow(/Only the owner/);
    await s.owner("decideApproval", { id: ask.id, allow: true });
    expect((await save({ lines: [s.hinges(10, { rate: 3000 })] })).needsOk).toBeTruthy(); // changed after the OK
    expect((await save()).saved).toBeTruthy();
    expect((await save({ requestId: uuid() })).needsOk).toBeTruthy(); // cannot be used again
    expect(await s.db("select 1 from held_bills where id = $1", [ask.heldId])).toHaveLength(0);
  });
  it("does not stretch an OK for credit to a bigger debt", async () => {
    const { id } = await s.owner("saveWorker", { name: "Limit 100", pin: "4322", maxDiscountBp: 0, maxCreditPerBill: 10000 });
    const boy = s.as(await s.load(id));
    const bill = { requestId: uuid(), customerId: s.ramesh, lines: [s.hinges(4)], payments: [{ method: "cash" as const, amount: 5000 }] };
    const ask = await boy("askOwner", { bill, held: { label: "x", total: 0, draft: {} } });
    await s.owner("decideApproval", { id: ask.id, allow: true });
    expect((await boy("saveBill", { ...bill, payments: [], approvalId: ask.id })).needsOk).toBeTruthy();
    expect((await boy("saveBill", { ...bill, approvalId: ask.id })).saved).toBeTruthy();
  });
});

describe("a party over the credit limit", () => {
  beforeAll(async () => void (await s.owner("correctStock", { stockItemId: s.hinge.items[0], counted: 500, reason: "Miscounted" })));
  const cash = (amount: number) => [{ method: "cash" as const, amount }];
  const small = async (creditLimit: number, more = {}) => (await s.owner("saveCustomer", { name: `Limit ${uuid().slice(0, 6)}`, creditLimit, ...more })).id;

  it("gets no bill from a worker, until the owner says yes", async () => {
    const id = await small(10000), bill = { requestId: uuid(), customerId: id, lines: [s.hinges(2)] }; // 106
    const n = (await s.db("select 1 from bills")).length;
    const why = /would owe ₹106. The credit limit is ₹100. Take ₹6 more now/;
    expect((await s.worker("saveBill", bill)).needsOk![0]).toMatch(why);
    expect((await s.worker("saveBill", { ...bill, ownerOk: true })).needsOk![0]).toMatch(why); // only an owner can say that
    expect((await s.owner("saveBill", bill)).needsOk![0]).toMatch(why);
    await expect(s.worker("saveBill", { ...bill, ownerPin: "0000" })).rejects.toThrow(/not the owner's PIN/);
    expect(await s.db("select 1 from bills")).toHaveLength(n);
    expect((await s.worker("saveBill", { ...bill, ownerPin: OWNER_PIN })).saved).toBeTruthy();
    // 6 rupees less than the limit leaves room for exactly nothing more
    const exact = await small(10000);
    await sell(s.worker, { customerId: exact, lines: [s.hinges(2)], payments: cash(600) });
    await sell(s.worker, { customerId: exact, lines: [s.hinges(2)], payments: cash(10600) });
  });

  it("asks even when the bill is paid in full, while they already owe more than the limit", async () => {
    const id = await small(50000);
    await sell(s.worker, { customerId: id, lines: [s.hinges(2)] });
    await s.owner("saveCustomer", { id, name: "Limit cut", creditLimit: 10000 });
    const bill = { customerId: id, lines: [s.hinges(2)], payments: cash(10600) };
    expect((await s.worker("saveBill", { requestId: uuid(), ...bill })).needsOk![0]).toMatch(/owes ₹106. The credit limit is ₹100/);
    await sell(s.owner, { ...bill, ownerOk: true });
  });

  it("the owner allows or denies the worker's request, for that bill and amount only", async () => {
    const id = await small(10000), bill = { requestId: uuid(), customerId: id, lines: [s.hinges(4)], payments: cash(5000) }; // 212, 162 on credit
    const ask = await s.worker("askOwner", { bill, held: { label: "x", total: 0, draft: {} } });
    expect(ask.headline).toMatch(/^Suresh asks to bill Limit .* over the credit limit$/);
    expect(await s.db("select customer_id, total from approvals where id = $1", [ask.id])).toEqual([{ customer_id: id, total: 21200 }]);
    await expect(s.worker("decideApproval", { id: ask.id, allow: true })).rejects.toThrow(/Only the owner/);
    await s.owner("decideApproval", { id: ask.id, allow: true });
    expect((await s.worker("saveBill", { ...bill, payments: [], approvalId: ask.id })).needsOk).toBeTruthy(); // a bigger debt
    expect((await s.worker("saveBill", { ...bill, saleType: "wholesale", approvalId: ask.id })).needsOk).toBeTruthy();
    expect((await s.worker("saveBill", { ...bill, approvalId: ask.id })).saved).toBeTruthy();

    const no = await s.worker("askOwner", { bill: { ...bill, requestId: uuid() }, held: { label: "x", total: 0, draft: {} } });
    await s.owner("decideApproval", { id: no.id, allow: false });
    expect((await s.worker("saveBill", { ...bill, requestId: uuid(), approvalId: no.id })).needsOk).toBeTruthy();
  });

  it("late payments never stop a bill", async () => {
    const id = await small(5000000, { opening: 20000, openingDate: addDays(today(), -200), paymentDays: 1 });
    await sell(s.worker, { customerId: id, lines: [s.hinges(1)] });
  });
});

describe("retail, wholesale, dates, GST and delivery", () => {
  const cash = [{ method: "cash" as const, amount: 1000000 }];
  const row = async (id: string) => (await s.db<Record<string, unknown>>("select * from bills where id = $1", [id]))[0];

  it("saves the kind of sale, and wholesale needs a party", async () => {
    const w = await sell(s.worker, { saleType: "wholesale", customerId: s.ramesh, lines: [s.hinges(1)] });
    expect((await row(w.id)).sale_type).toBe("wholesale");
    await expect(sell(s.worker, { saleType: "wholesale", customerId: null, lines: [s.hinges(1)], payments: cash })).rejects.toThrow(/Choose the party/);
    await expect(s.worker("saveBill", { requestId: uuid(), saleType: undefined, customerId: s.ramesh, lines: [s.hinges(1)] })).rejects.toThrow(/retail or wholesale/);
  });

  it("puts an earlier date on the bill, its dues and its money, but not a later one", async () => {
    const day = addDays(today(), -40);
    const b = await sell(s.owner, { customerId: s.ramesh, billDate: day, lines: [s.hinges(2)], payments: [{ method: "cash", amount: 100 }] });
    expect((await row(b.id)).bill_date).toBe(day);
    expect(b.number).toContain(fyOf(day));
    expect(await s.db("select distinct entry_date as d from customer_entries where bill_id = $1", [b.id])).toEqual([{ d: day }]);
    expect(await s.db("select paid_on as d from payments where bill_id = $1", [b.id])).toEqual([{ d: day }]);
    await expect(sell(s.worker, { customerId: s.ramesh, billDate: day, lines: [s.hinges(1)] })).rejects.toThrow(/Only the owner/);
    await expect(sell(s.owner, { customerId: s.ramesh, billDate: addDays(today(), 1), lines: [s.hinges(1)] })).rejects.toThrow(/future/);
  });

  it("charges GST by item, as one rate, as an amount, or not at all", async () => {
    const go = async (gst: { mode: "item" | "percent" | "amount" | "none"; value?: number }, customerId = s.ramesh) => {
      const b = await row((await sell(s.owner, { customerId, lines: [s.sheets(1), s.hinges(2)], gst, ownerOk: true })).id); // 3,520 + 90
      return [b.cgst, b.sgst, b.igst, b.total];
    };
    expect(await go({ mode: "item" })).toEqual([32490, 32490, 0, 426000]);
    expect(await go({ mode: "percent", value: 500 })).toEqual([9025, 9025, 0, 379100]);
    expect(await go({ mode: "amount", value: 10001 })).toEqual([5001, 5000, 0, 371000]);
    expect(await go({ mode: "amount", value: 10001 }, s.haryana)).toEqual([0, 0, 10001, 371000]);
    expect(await go({ mode: "none" })).toEqual([0, 0, 0, 361000]);
    await expect(go({ mode: "amount", value: 361001 })).rejects.toThrow(/more than the goods/);
    await expect(go({ mode: "percent", value: 4001 })).rejects.toThrow(/at most 40%/);
  });

  it("returns on a bill with a typed GST amount add up to the bill", async () => {
    const b = await sell(s.owner, { customerId: s.ramesh, lines: [s.hinges(3), s.sheets(1)], gst: { mode: "amount", value: 7777 }, ownerOk: true });
    const [h, p] = await s.db<{ id: string }>("select id from bill_items where bill_id = $1 order by line_no", [b.id]);
    const back = (id: string, qty: number) => s.owner("returnItems", { requestId: uuid(), billId: b.id, restock: true, settle: "balance", items: [{ billItemId: id, qty }] });
    const parts = [await back(h.id, 1), await back(p.id, 1), await back(h.id, 2)];
    expect(parts.reduce((a, x) => a + x.total, 0)).toBe(b.total);
  });

  it("keeps a driver with several vehicles, and the delivery can change after the bill is saved", async () => {
    const d = await s.worker("saveDriver", { name: "Raju", phone: "98100 00099", vehicle: "dl 1lx 4521" });
    expect(d.vehicles).toEqual(["DL1LX4521"]);
    expect((await s.worker("saveDriver", { id: d.id, name: "Raju", phone: "9810000099", vehicle: "HR55 A 1" })).vehicles).toEqual(["DL1LX4521", "HR55A1"]);
    await expect(s.worker("saveDriver", { name: "Other", phone: "9810000099" })).rejects.toThrow(/Raju already has this phone/);
    await expect(s.worker("saveDriver", { id: d.id, name: "Raju", phone: "9810000099", vehicle: "??" .padEnd(3, "A") })).rejects.toThrow(/vehicle number/);
    const b = await sell(s.worker, { customerId: s.ramesh, lines: [s.hinges(1)], note: "Call first", delivery: { at: "Site 4", driverId: d.id, vehicle: "HR55A1" } });
    expect(await row(b.id)).toMatchObject({ note: "Call first", delivery_date: null, delivery_at: "Site 4", driver_name: "Raju", driver_phone: "9810000099", vehicle_number: "HR55A1" });
    await s.worker("saveDelivery", { billId: b.id, delivery: { date: addDays(today(), 2), at: "Site 5", driverId: d.id, vehicle: "DL1LX4521" } });
    expect(await row(b.id)).toMatchObject({ delivery_date: addDays(today(), 2), delivery_at: "Site 5", vehicle_number: "DL1LX4521" });
    await expect(s.worker("saveDelivery", { billId: b.id, delivery: { driverId: d.id, vehicle: "UP16Z1" } })).rejects.toThrow(/vehicle again/);
    await expect(s.worker("saveDelivery", { billId: b.id, delivery: { driverId: uuid() } })).rejects.toThrow(/driver again/);
    await s.worker("saveDelivery", { billId: b.id, delivery: {} });
    expect(await row(b.id)).toMatchObject({ delivery_date: null, driver_id: null, driver_name: "" });
  });
});

describe("cancelling", () => {
  it("puts back stock and balance, keeps the bill and its number", async () => {
    const [stock, owes] = [await s.stock(s.ply.items[0]), await s.owes(s.ramesh)];
    const b = await sell(s.worker, { customerId: s.ramesh, lines: [s.sheets(2)], payments: [{ method: "cash", amount: 100000 }] });
    await s.worker("cancelBill", { id: b.id, reason: "Wrong item", money: "undo" });
    expect(await s.stock(s.ply.items[0])).toBe(stock);
    expect(await s.owes(s.ramesh)).toBe(owes);
    expect((await s.db("select status, cancel_reason, number from bills where id = $1", [b.id]))[0]).toEqual({ status: "cancelled", cancel_reason: "Wrong item", number: b.number });
    await expect(s.worker("cancelBill", { id: b.id, reason: "Again", money: "undo" })).rejects.toThrow(/already/);
  });
  it("can keep the money on the account", async () => {
    const owes = await s.owes(s.ramesh);
    const b = await sell(s.owner, { customerId: s.ramesh, lines: [s.hinges(2)], payments: [{ method: "cash", amount: 10600 }] });
    await s.owner("cancelBill", { id: b.id, reason: "Changed mind", money: "keep" });
    expect(await s.owes(s.ramesh)).toBe(owes - 10600);
  });
  it("sends a worker to the owner for someone else's bill, and an old month to a return", async () => {
    const b = await sell(s.owner, { customerId: s.ramesh, lines: [s.hinges(1)] });
    await expect(s.worker("cancelBill", { id: b.id, reason: "Wrong", money: "undo" })).rejects.toThrow(/Only the owner/);
    await asAdmin((tx) => tx.many("update bills set bill_date = $2 where id = $1", [b.id, addDays(today(), -40)]));
    await expect(s.owner("cancelBill", { id: b.id, reason: "Wrong", money: "undo" })).rejects.toThrow(/earlier month/);
  });
});

describe("returns", () => {
  it("add up to the bill exactly when everything comes back in parts", async () => {
    const [stock, owes] = [await s.stock(s.ply.items[0]), await s.owes(s.ramesh)];
    const b = await sell(s.owner, { customerId: s.ramesh, lines: [s.sheets(3, { rate: 10333 }), s.hinges(7)], ownerOk: true });
    // As bills looked while discounts were given: more before the discount, the same after it
    await asAdmin(async (tx) => {
      await tx.many("update bill_items set gross = gross + 500, discount = 101, bill_discount = 399 where bill_id = $1", [b.id]);
      await tx.many("update bills set gross = gross + 1000, line_discount = 202, bill_discount = 798 where id = $1", [b.id]);
    });
    const items = await s.db<{ id: string }>("select id from bill_items where bill_id = $1 order by line_no", [b.id]);
    const back = (list: [number, number][]) => s.owner("returnItems", { requestId: uuid(), billId: b.id, restock: true, settle: "balance", items: list.map(([i, qty]) => ({ billItemId: items[i].id, qty })) });
    const parts = [await back([[0, 1]]), await back([[0, 1], [1, 3]]), await back([[1, 4], [0, 1]])];
    expect(parts.reduce((a, p) => a + p.total, 0)).toBe(b.total);
    expect(await s.owes(s.ramesh)).toBe(owes);
    expect(await s.stock(s.ply.items[0])).toBe(stock);
    await expect(back([[0, 1]])).rejects.toThrow(/Only 0 sheets/);
    await expect(s.owner("cancelBill", { id: b.id, reason: "Wrong", money: "undo" })).rejects.toThrow(/returned/);
    const [{ d }] = await s.db<{ d: number }>("select sum(taxable) as d from credit_note_items where bill_item_id = any($1)", [items.map((i) => i.id)]);
    expect(d).toBe((await s.db<{ taxable: number }>("select taxable from bills where id = $1", [b.id]))[0].taxable);
  });

  it("two people returning the same item at once cannot return it twice", async () => {
    const b = await sell(s.owner, { customerId: s.ramesh, lines: [s.hinges(2)] });
    const [i] = await s.db<{ id: string }>("select id from bill_items where bill_id = $1", [b.id]);
    const back = () => s.owner("returnItems", { requestId: uuid(), billId: b.id, restock: true, settle: "balance", items: [{ billItemId: i.id, qty: 2 }] });
    const r = await Promise.allSettled([back(), back()]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  });

  it("keeps damaged goods out of stock and gives money back only with the owner's PIN", async () => {
    const b = await sell(s.worker, { customerId: null, lines: [s.hinges(4)], payments: [{ method: "cash", amount: 21200 }] });
    const stock = await s.stock(s.hinge.items[0]);
    const [i] = await s.db<{ id: string }>("select id from bill_items where bill_id = $1", [b.id]);
    const back = { requestId: uuid(), billId: b.id, restock: false, settle: "refund" as const, items: [{ billItemId: i.id, qty: 1 }] };
    await expect(s.worker("returnItems", { ...back, settle: "balance" })).rejects.toThrow(/walk-in/);
    await expect(s.worker("returnItems", back)).rejects.toThrow(/PIN/);
    const r = await s.worker("returnItems", { ...back, ownerPin: OWNER_PIN });
    expect(r.total).toBe(5300);
    expect(r.number).toMatch(/^CN\//);
    expect(await s.stock(s.hinge.items[0])).toBe(stock);
    expect(await s.db("select direction, amount from payments where credit_note_id = $1", [r.id])).toEqual([{ direction: "out", amount: 5300 }]);
    expect((await s.worker("returnItems", { ...back, ownerPin: OWNER_PIN })).id).toBe(r.id); // pressed twice
  });
});
