import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { addDays, today } from "@/lib/dates";
import { booksAreRight, openShop, sell, uuid, type Shop } from "./shop";

let s: Shop;
beforeAll(async () => void (s = await openShop()));
afterEach(async () => expect(await booksAreRight()).toEqual([]));
const pay = (customerId: string, amount: number, more = {}) => ({ customerId, amount, method: "cash" as const, paidOn: today(), ...more });

describe("payments", () => {
  it("saves a page of payments, each on its own account with its own receipt", async () => {
    const [a, b] = [await s.owes(s.ramesh), await s.owes(s.haryana)];
    const requestId = uuid();
    const page = { requestId, direction: "in" as const, lines: [pay(s.ramesh, 1000, { note: "Site" }), pay(s.haryana, 2000, { method: "cheque" }), pay(s.ramesh, 300)] };
    const r = await s.worker("savePayments", page);
    expect(new Set(r.payments.map((p) => p.number)).size).toBe(3);
    expect([await s.owes(s.ramesh), await s.owes(s.haryana)]).toEqual([a - 1300, b - 2000]);
    expect((await s.worker("savePayments", page)).payments).toEqual(r.payments); // pressed twice
    expect(await s.owes(s.ramesh)).toBe(a - 1300);
  });

  it("saves nothing when one line is wrong, and names the line", async () => {
    const owes = await s.owes(s.ramesh);
    const n = async () => (await s.db("select 1 from payments")).length, before = await n();
    const go = (bad: object) => s.worker("savePayments", { requestId: uuid(), direction: "in", lines: [pay(s.ramesh, 1000), { ...pay(s.ramesh, 500), ...bad }] });
    await expect(go({ customerId: uuid() })).rejects.toMatchObject({ lines: { 1: "Choose the name again" } });
    await expect(go({ customerId: null })).rejects.toMatchObject({ lines: { 1: "Choose the name from the list" } });
    await expect(go({ amount: 0 })).rejects.toMatchObject({ lines: { 1: "Enter the amount" } });
    await expect(go({ paidOn: addDays(today(), 1) })).rejects.toMatchObject({ lines: { 1: "The date is in the future" } });
    expect([await s.owes(s.ramesh), await n()]).toEqual([owes, before]);
  });

  it("lets only the owner enter money paid out, unless a worker is allowed", async () => {
    const { id: supplierId } = await s.owner("saveSupplier", { name: "Sagar Ply" });
    const owes = await s.owes(s.ramesh);
    const out = { requestId: uuid(), direction: "out" as const, lines: [{ supplierId, amount: 4500000, method: "bank" as const, paidOn: today(), note: "SP/883" }, pay(s.ramesh, 300)] };
    await expect(s.worker("savePayments", out)).rejects.toThrow(/Only the owner/);
    await s.owner("savePayments", out);
    expect(await s.owes(s.ramesh)).toBe(owes + 300);
    await expect(s.owner("savePayments", { requestId: uuid(), direction: "in", lines: [{ supplierId, amount: 1, method: "cash", paidOn: today() }] })).rejects.toThrow();
  });

  it("brings the dues back when a cheque bounces", async () => {
    const owes = await s.owes(s.ramesh);
    const { payments: [p] } = await s.worker("savePayments", { requestId: uuid(), direction: "in", lines: [pay(s.ramesh, 700, { method: "cheque" })] });
    await s.owner("cancelPayment", { id: p.id, reason: "Cheque bounced" });
    expect(await s.owes(s.ramesh)).toBe(owes);
    await expect(s.owner("cancelPayment", { id: p.id, reason: "Again" })).rejects.toThrow(/already/);
    const old = await s.worker("savePayments", { requestId: uuid(), direction: "in", lines: [pay(s.ramesh, 700, { paidOn: addDays(today(), -3) })] });
    await expect(s.worker("cancelPayment", { id: old.payments[0].id, reason: "Mistake" })).rejects.toThrow(/Only the owner/);
  });

  it("works out the cash that should be in the drawer", async () => {
    const t = await openShop();
    await sell(t.worker, { customerId: null, lines: [t.hinges(10)], payments: [{ method: "cash", amount: 53100 }] }); // +531
    await sell(t.worker, { customerId: null, lines: [t.hinges(10)], payments: [{ method: "upi", amount: 53100 }] });
    const wrong = await sell(t.worker, { customerId: null, lines: [t.hinges(10)], payments: [{ method: "cash", amount: 53100 }] });
    await t.worker("cancelBill", { id: wrong.id, reason: "Mistake", money: "undo" }); // back out
    await t.owner("savePayments", { requestId: uuid(), direction: "in", lines: [pay(t.ramesh, 20000)] }); // +200
    await t.owner("savePayments", { requestId: uuid(), direction: "out", lines: [pay(t.ramesh, 5000)] }); // -50
    const day = { day: today(), openingCash: 500000, counted: 560000, leftInDrawer: 500000 };
    await expect(t.worker("closeDay", day)).rejects.toThrow(/Only the owner/);
    expect(await t.owner("closeDay", day)).toEqual({ expected: 568100, difference: -8100 });
    await expect(t.owner("closeDay", day)).rejects.toThrow(/already closed/);
  });
});

describe("stock", () => {
  it("adds goods in, with cost only from the owner", async () => {
    const { id: supplierId } = await s.owner("saveSupplier", { name: "Verma Hardware" });
    const before = await s.stock(s.hinge.items[0]);
    const g = { requestId: uuid(), supplierId, supplierBillNo: "V/12", receivedOn: today(), items: [{ stockItemId: s.hinge.items[0], qty: 50 }] };
    await expect(s.worker("saveGoodsIn", { ...g, items: [{ ...g.items[0], cost: 3000 }] })).rejects.toThrow(/Only the owner/);
    const { id } = await s.worker("saveGoodsIn", g);
    expect((await s.worker("saveGoodsIn", g)).id).toBe(id);
    expect(await s.stock(s.hinge.items[0])).toBe(before + 50);
    await expect(s.worker("saveGoodsIn", { ...g, requestId: uuid(), supplierBillNo: "v/12" })).rejects.toThrow(/already entered/);
    const [x] = await s.db<{ id: string }>("select id from purchase_items where purchase_id = $1", [id]);
    await s.owner("saveCosts", { purchaseId: id, costs: [{ itemId: x.id, cost: 3000 }] });
    const b = await sell(s.worker, { customerId: s.ramesh, lines: [s.hinges(1)] });
    expect(await s.db("select cost from bill_items where bill_id = $1", [b.id])).toEqual([{ cost: 3000 }]);
    await s.owner("cancelGoodsIn", { id, reason: "Entered twice" });
    expect(await s.stock(s.hinge.items[0])).toBe(before - 1);
  });

  it("corrects a count with a reason, and keeps the history", async () => {
    await s.worker("correctStock", { stockItemId: s.ply.items[0], counted: 38, reason: "Broken" });
    expect(await s.stock(s.ply.items[0])).toBe(38);
    expect((await s.db("select delta, qty_after, kind, reason from stock_movements where stock_item_id = $1 order by seq desc limit 1", [s.ply.items[0]]))[0])
      .toEqual({ delta: -2, qty_after: 38, kind: "correction", reason: "Broken" });
    await expect(s.worker("correctStock", { stockItemId: s.ply.items[0], counted: 37.5, reason: "Broken" })).rejects.toThrow(/whole number/);
  });

  it("sells by weight in fractions", async () => {
    const nails = await s.product({ name: "Nails", word: "kg", uqc: "KGS", allowFraction: true, rate: 12000, opening: 20.5 });
    await sell(s.owner, { customerId: s.ramesh, lines: [{ productId: nails.id, stockItemId: nails.items[0], qty: 1.25, rate: 12000 }] });
    expect(await s.stock(nails.items[0])).toBe(19.25);
  });

  it("will not remove a size that still has stock", async () => {
    const p = { id: s.ply.id, name: "BWP ply 18 mm", unit: "sqft" as const, dimUnit: "ft" as const, word: "sheet", rate: 11000, gstBp: 1800 };
    await expect(s.owner("saveProduct", { ...p, sizes: [{ id: s.ply.items[0], length: 8, width: 4 }] })).rejects.toThrow(/still has 5/);
    await expect(s.worker("saveProduct", { ...p, sizes: [] })).rejects.toThrow(/Only the owner/);
  });
});

describe("the first day", () => {
  const products = "Name,Type,Sold by,Size,Price,GST %,HSN,Stock,Low level\nMR ply 12 mm,Plywood,sq ft,8x4 ft,62,18,4412,27,5\nMR ply 12 mm,Plywood,sq ft,7x4 ft,62,18,4412,14,\nFlush door,Doors,sq ft,84x36 in,145,18,,11,\nWood glue 1 kg,Hardware,tub,,320,18,3506,28,\n";
  it("uploads items and stock, all or nothing", async () => {
    const t = await openShop();
    const n = async () => (await t.db("select 1 from products")).length;
    const bad = await t.owner("importSheet", { kind: "products", save: true, text: products + "Bad item,,sq ft,big,10,18,,1,\n" });
    expect(bad).toMatchObject({ saved: 0, problems: [{ row: 6 }] });
    expect(await n()).toBe(2);
    expect(await t.owner("importSheet", { kind: "products", save: false, text: products })).toMatchObject({ saved: 0, problemCount: 0, summary: "3 items, 4 sizes" });
    expect(await n()).toBe(2);
    expect((await t.owner("importSheet", { kind: "products", save: true, text: products })).saved).toBe(3);
    expect(await t.db("select s.length, s.qty, p.word from stock_items s join products p on p.id = s.product_id where p.name in ('MR ply 12 mm', 'Flush door') order by s.length"))
      .toEqual([{ length: 7, qty: 14, word: "sheet" }, { length: 8, qty: 27, word: "sheet" }, { length: 84, qty: 11, word: "door" }]);
    expect((await t.owner("importSheet", { kind: "products", save: true, text: products })).problemCount).toBe(3); // same sheet again
  });
  it("uploads what customers owe, with its real age", async () => {
    const t = await openShop();
    const r = await t.owner("importSheet", { kind: "customers", save: true, text: "Name\tPhone\tOwes\tSince\tCredit limit\nImran\t98100 00031\t46,200\t15/09/2026\t60000\nMeena\t\t-3000\t\t\n" });
    expect(r).toMatchObject({ saved: 2, problemCount: 0 });
    expect(await t.db("select c.balance, c.phone, e.entry_date from customers c join customer_entries e on e.customer_id = c.id where c.name = 'Imran'")).toEqual([{ balance: 4620000, phone: "9810000031", entry_date: "2026-09-15" }]);
    expect(await t.db("select balance from customers where name = 'Meena'")).toEqual([{ balance: -300000 }]);
  });
  it("corrects a first-day figure without editing history", async () => {
    const { id } = await s.owner("saveCustomer", { name: "Opening", opening: 5000 });
    await s.owner("saveCustomer", { id, name: "Opening", opening: 7000 });
    expect(await s.owes(id)).toBe(7000);
    await expect(s.worker("saveCustomer", { id, name: "Opening", opening: 0 })).rejects.toThrow(/Only the owner/);
  });
});
