import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { addDays, fyOf, today } from "@/lib/dates";
import { asAdmin, booksAreRight, openShop, sell, tick, uuid, type Shop } from "./shop";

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
    expect(await s.due(supplierId)).toBe(-4500000);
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
    const day = { day: today(), openingCash: 500000, counted: 560000 };
    await expect(t.worker("closeDay", day)).rejects.toThrow(/Only the owner/);
    await tick(t, today());
    expect(await t.owner("closeDay", day)).toEqual({ expected: 568100, difference: -8100 });
    await expect(t.owner("closeDay", day)).rejects.toThrow(/already closed/);
  });
});

describe("purchases", () => {
  const supplier = async (more = {}) => (await s.owner("saveSupplier", { name: `Supplier ${uuid().slice(0, 6)}`, ...more })).id;
  const lines = (id: string) => s.db<{ id: string }>("select id from purchase_items where purchase_id = $1 order by line_no", [id]);

  it("adds stock and what the shop owes, with rates only from the owner", async () => {
    const supplierId = await supplier(), before = await s.stock(s.hinge.items[0]);
    const g = { requestId: uuid(), supplierId, supplierBillNo: "V/12", receivedOn: today(), items: [{ stockItemId: s.hinge.items[0], qty: 50 }] };
    await expect(s.worker("savePurchase", { ...g, items: [{ ...g.items[0], cost: 3000 }] })).rejects.toThrow(/Only the owner/);
    await expect(s.worker("savePurchase", { ...g, gst: { mode: "amount", value: 1 } })).rejects.toThrow(/Only the owner/);
    const { id, number } = await s.worker("savePurchase", g);
    expect(number).toBe(`P/${fyOf(today())}/1`);
    expect(await s.worker("savePurchase", g)).toEqual({ id, number });
    expect(await s.stock(s.hinge.items[0])).toBe(before + 50);
    expect(await s.due(supplierId)).toBe(0);
    await expect(s.worker("savePurchase", { ...g, requestId: uuid(), supplierBillNo: "v/12" })).rejects.toThrow(/already entered/);

    // The owner fills in the rate later, then corrects it
    const [x] = await lines(id);
    await expect(s.worker("saveCosts", { purchaseId: id, costs: [] })).rejects.toThrow(/Only the owner/);
    await s.owner("saveCosts", { purchaseId: id, costs: [{ itemId: x.id, cost: 3000 }], gst: { mode: "percent", value: 1800 } });
    expect(await s.due(supplierId)).toBe(177000); // 1,500 + 18%
    await s.owner("saveCosts", { purchaseId: id, costs: [{ itemId: x.id, cost: 3000 }] });
    expect(await s.due(supplierId)).toBe(150000);
    const b = await sell(s.worker, { customerId: s.ramesh, lines: [s.hinges(1)] });
    expect(await s.db("select cost from bill_items where bill_id = $1", [b.id])).toEqual([{ cost: 3000 }]);

    await s.owner("savePayments", { requestId: uuid(), direction: "out", lines: [{ supplierId, amount: 100000, method: "bank", paidOn: today() }] });
    expect(await s.due(supplierId)).toBe(50000);
    await s.owner("cancelPurchase", { id, reason: "Entered twice" });
    expect(await s.stock(s.hinge.items[0])).toBe(before - 1);
    expect(await s.due(supplierId)).toBe(-100000); // they hold the shop's money
    await expect(s.owner("cancelPurchase", { id, reason: "Again" })).rejects.toThrow(/already/);
  });

  it("numbers have no gap, and a typed GST amount is kept", async () => {
    const supplierId = await supplier({ opening: 7000 });
    const go = (more = {}) => s.owner("savePurchase", { requestId: uuid(), supplierId, receivedOn: today(), items: [{ stockItemId: s.hinge.items[0], qty: 10, cost: 1005 }, { stockItemId: s.ply.items[1], qty: 1 }], ...more });
    await expect(go({ gst: { mode: "amount", value: 10051 } })).rejects.toThrow(/more than the goods/);
    const one = await go({ gst: { mode: "amount", value: 1833 } }), two = await go();
    expect(Number(two.number.split("/")[2])).toBe(Number(one.number.split("/")[2]) + 1);
    expect(await s.db("select taxable, gst, gst_bp, round_off, total from purchases where id = $1", [one.id])).toEqual([{ taxable: 10050, gst: 1833, gst_bp: 1800, round_off: 17, total: 11900 }]);
    expect(await s.due(supplierId)).toBe(7000 + 11900 + 10100); // halves of a rupee go up
    await s.owner("saveSupplier", { id: supplierId, name: "Renamed", opening: 0 });
    expect(await s.due(supplierId)).toBe(22000);
    await expect(s.worker("saveSupplier", { id: supplierId, name: "Renamed", opening: 5 })).rejects.toThrow(/Only the owner/);
  });

  it("sends goods back with their own number, in parts that add up", async () => {
    const supplierId = await supplier(), left = await s.stock(s.ply.items[1]);
    const { id } = await s.owner("savePurchase", { requestId: uuid(), supplierId, receivedOn: today(), gst: { mode: "percent", value: 1800 }, items: [{ stockItemId: s.ply.items[1], qty: 3, cost: 33333 }] });
    const owed = await s.due(supplierId), [x] = await lines(id);
    const back = (qty: number, more = {}) => s.owner("returnPurchase", { requestId: uuid(), purchaseId: id, items: [{ itemId: x.id, qty }], settle: "balance", ...more });
    await expect(s.worker("returnPurchase", { requestId: uuid(), purchaseId: id, items: [{ itemId: x.id, qty: 1 }], settle: "balance" })).rejects.toThrow(/Only the owner/);
    await expect(back(4)).rejects.toThrow(/Only 3 sheets can go back/);
    const requestId = uuid(), one = await back(1, { requestId });
    expect(one.number).toBe(`PR/${fyOf(today())}/1`);
    expect(await back(1, { requestId })).toEqual(one); // pressed twice
    expect(await s.due(supplierId)).toBe(owed - one.total);
    expect(await s.stock(s.ply.items[1])).toBe(left + 2);
    await expect(s.owner("cancelPurchase", { id, reason: "Wrong" })).rejects.toThrow(/sent back/);
    await expect(s.owner("saveCosts", { purchaseId: id, costs: [] })).rejects.toThrow(/sent back/);

    const two = await back(2, { settle: "refund", method: "cash" });
    expect(one.total + two.total).toBe(owed);
    expect(await s.due(supplierId)).toBe(owed - one.total); // money came back, so only the first one lowers it
    const [pay] = await s.db<{ id: string }>("select id from payments where purchase_return_id = $1 and direction = 'in'", [two.id]);
    await s.owner("cancelPayment", { id: pay.id, reason: "Cheque bounced" });
    expect(await s.due(supplierId)).toBe(0);
    await expect(back(1)).rejects.toThrow(/Only 0/);
  });

  it("needs a rate and the goods on the shelf before they go back", async () => {
    const p = await s.product({ name: "Handles" });
    const { id } = await s.worker("savePurchase", { requestId: uuid(), supplierId: await supplier(), receivedOn: today(), items: [{ stockItemId: p.items[0], qty: 5 }] });
    const [x] = await lines(id), back = () => s.owner("returnPurchase", { requestId: uuid(), purchaseId: id, items: [{ itemId: x.id, qty: 4 }], settle: "balance" });
    await expect(back()).rejects.toThrow(/Enter the rate of Handles/);
    await s.owner("saveCosts", { purchaseId: id, costs: [{ itemId: x.id, cost: 100 }] });
    await sell(s.owner, { customerId: s.ramesh, lines: [{ productId: p.id, stockItemId: p.items[0], qty: 2, rate: 10000 }] });
    await expect(back()).rejects.toThrow(/Only 3 pieces of Handles in stock/);
  });

  it("leaves purchases and payments from before supplier accounts out of the balance", async () => {
    const supplierId = await supplier(), [u] = await s.db<{ id: string }>("select id from users where role = 'owner'");
    const [old, pay] = await asAdmin(async (tx) => {
      const id = await tx.insert("purchases", { business_id: s.businessId, request_id: uuid(), supplier_id: supplierId, received_on: today(), created_by: u.id });
      await tx.insert("purchase_items", { business_id: s.businessId, purchase_id: id, line_no: 1, stock_item_id: s.hinge.items[0], qty: 2, cost: 5000 });
      await tx.insert("stock_movements", { business_id: s.businessId, stock_item_id: s.hinge.items[0], delta: 2, kind: "goods_in", purchase_id: id, user_id: u.id });
      return [id, await tx.insert("payments", { business_id: s.businessId, request_id: uuid(), number: "PV/x", direction: "out", supplier_id: supplierId, amount: 900, method: "cash", paid_on: today(), created_by: u.id })];
    });
    await s.owner("cancelPayment", { id: pay, reason: "Mistake" });
    const [x] = await lines(old);
    await s.owner("saveCosts", { purchaseId: old, costs: [{ itemId: x.id, cost: 6000 }] });
    expect(await s.due(supplierId)).toBe(0);
    const r = await s.owner("returnPurchase", { requestId: uuid(), purchaseId: old, items: [{ itemId: x.id, qty: 1 }], settle: "balance" });
    expect([r.total, await s.due(supplierId)]).toEqual([6000, -6000]);
  });
});

describe("stock", () => {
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
    await expect(s.owner("saveProduct", { ...p, sizes: [{ id: s.ply.items[0], length: 8, width: 4 }] })).rejects.toThrow(/still has \d/);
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
