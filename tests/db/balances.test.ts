import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { addDays, today } from "@/lib/dates";
import { gstReport } from "@/server/gst";
import { statementPdf } from "@/server/pdf";
import * as q from "@/server/queries";
import { booksAreRight, openShop, reader, sell, uuid, written, type Shop } from "./shop";

let s: Shop, supplierId: string, payer: Shop["owner"], payerId: string;
beforeAll(async () => {
  s = await openShop();
  supplierId = (await s.owner("saveSupplier", { name: "Sagar Ply", opening: 900000 })).id;
  payerId = (await s.owner("saveWorker", { name: "Mohan", pin: "5678", maxDiscountBp: 0, canPayOut: true })).id;
  payer = s.as(await s.load(payerId));
});
afterEach(async () => expect(await booksAreRight()).toEqual([]));

const party = async (more = {}) => (await s.owner("saveCustomer", { name: `Party ${uuid().slice(0, 6)}`, creditLimit: 5000000, ...more })).id;
const day = (d = today()) => reader(s)((c) => q.day(c, d));
const age = async (id: string) => { const { b30, b60, b90, older } = (await reader(s)((c) => q.account(c, id)))!.aged; return { b30, b60, b90, older }; };
const count = async () => (await s.db("select 1 from adjustments")).length;

describe("a party paid a supplier directly", () => {
  const direct = (customerId: string, more = {}) => ({ requestId: uuid(), customerId, supplierId, amount: 30000, day: today(), ...more });

  it("lowers both balances once, however often it is sent", async () => {
    const id = await party({ opening: 50000 }), due = await s.due(supplierId), n = await count(), entry = direct(id, { note: " For the Dwarka site " });
    const all = await Promise.all([1, 2, 3].map(() => s.owner("saveDirect", entry)));
    expect(new Set(all.map((x) => x.id)).size).toBe(1);
    expect(await s.owner("saveDirect", { ...entry, amount: 99 })).toEqual(all[0]);
    expect([await s.owes(id), await s.due(supplierId), await count()]).toEqual([20000, due - 30000, n + 1]);
    expect(await s.db("select kind, amount, note, status from adjustments where id = $1", [all[0].id])).toEqual([{ kind: "direct", amount: 30000, note: "For the Dwarka site", status: "ok" }]);
    expect((await s.db<{ summary: string }>("select summary from change_log where subject_id = $1", [all[0].id])).map((x) => x.summary)).toEqual([expect.stringMatching(/paid ₹300 directly to Sagar Ply. For the Dwarka site$/)]);
  });

  it("may take both balances below nothing", async () => {
    const id = await party(), { id: other } = await s.owner("saveSupplier", { name: "Owed nothing" });
    await s.owner("saveDirect", direct(id, { supplierId: other }));
    expect([await s.owes(id), await s.due(other)]).toEqual([-30000, -30000]);
  });

  it("is for the owner and a worker who may pay out, and only the owner cancels it", async () => {
    const id = await party();
    await expect(s.worker("saveDirect", direct(id))).rejects.toThrow(/Only the owner/);
    const { id: x } = await payer("saveDirect", direct(id));
    for (const w of [s.worker, payer]) await expect(w("cancelAdjustment", { id: x, reason: "Wrong person" })).rejects.toThrow(/Only the owner/);
    expect(await s.owes(id)).toBe(-30000);
    // The worker who may pay out sees the entry, but not what the shop owes the supplier
    const seen = await reader(s)(async (c) => ({ list: await q.directPayments(c, today()), page: await q.supplierPage(c, supplierId), all: await q.suppliers(c) }), payerId);
    expect(seen.list.find((r) => r.id === x)).toMatchObject({ supplier: "Sagar Ply", amount: 30000, by: "Mohan", status: "ok" });
    expect([seen.page!.supplier.balance, seen.page!.entries, seen.all.every((v) => v.balance === null)]).toEqual([null, [], true]);
  });

  it("refuses bad amounts, dates and names, and saves nothing", async () => {
    const id = await party(), due = await s.due(supplierId), n = await count();
    const go = (more: object) => s.owner("saveDirect", direct(id, more));
    for (const amount of [0, -100, 1.5, 1e12]) await expect(go({ amount }), String(amount)).rejects.toThrow();
    await expect(go({ day: addDays(today(), 1) })).rejects.toThrow(/future/);
    await expect(go({ day: "1999-12-31" })).rejects.toThrow(/Check the date/);
    await expect(go({ day: "2026-02-30" })).rejects.toThrow(/date/);
    await expect(go({ customerId: uuid() })).rejects.toThrow(/party again/);
    await expect(go({ customerId: supplierId })).rejects.toThrow(/party again/);
    await expect(go({ supplierId: uuid() })).rejects.toThrow(/supplier again/);
    await expect(go({ supplierId: null })).rejects.toThrow();
    await expect(go({ note: "x".repeat(201) })).rejects.toThrow(/at most 200/);
    expect([await s.owes(id), await s.due(supplierId), await count()]).toEqual([0, due, n]);
  });

  it("clears the oldest dues first, and cancelling brings them back with their old age", async () => {
    const id = await party({ opening: 100000, openingDate: addDays(today(), -100) }), due = await s.due(supplierId);
    await sell(s.owner, { customerId: id, lines: [s.hinges(1)] });
    const was = await age(id);
    expect(was).toEqual({ b30: 5300, b60: 0, b90: 0, older: 100000 });
    const { id: x } = await s.owner("saveDirect", direct(id, { amount: 100000 }));
    expect(await age(id)).toEqual({ b30: 5300, b60: 0, b90: 0, older: 0 });
    expect((await reader(s)(q.dues)).find((d) => d.id === id)).toMatchObject({ lastPaid: today(), balance: 5300 });
    await s.owner("cancelAdjustment", { id: x, reason: "Wrong person" });
    expect(await age(id)).toEqual(was);
    expect((await reader(s)(q.dues)).find((d) => d.id === id)).toMatchObject({ lastPaid: null, balance: 105300 });
    expect([await s.owes(id), await s.due(supplierId)]).toEqual([105300, due]);
    await expect(s.owner("cancelAdjustment", { id: x, reason: "Again" })).rejects.toThrow(/already cancelled/);
    await expect(s.owner("cancelAdjustment", { id: uuid(), reason: "Nothing" })).rejects.toThrow(/not found/);
    await expect(s.owner("cancelAdjustment", { id: x, reason: "" })).rejects.toThrow(/Say why/);
    expect(await s.db("select status, cancelled_on, cancel_reason from adjustments where id = $1", [x])).toEqual([{ status: "cancelled", cancelled_on: today(), cancel_reason: "Wrong person" }]);
  });

  it("two people cancelling at once undo it once", async () => {
    const id = await party(), { id: x } = await s.owner("saveDirect", direct(id));
    const r = await Promise.allSettled([1, 2].map(() => s.owner("cancelAdjustment", { id: x, reason: "Entered twice" })));
    expect(r.filter((y) => y.status === "fulfilled")).toHaveLength(1);
    expect(await s.owes(id)).toBe(0);
  });

  it("never touches the drawer or the day's money, and is told apart", async () => {
    const id = await party(), before = await day(), y = addDays(today(), -1), old = await day(y);
    const { id: x } = await s.owner("saveDirect", direct(id));
    await s.owner("saveDirect", direct(id, { day: y, amount: 700 }));
    await s.owner("changeBalance", { requestId: uuid(), customerId: id, amount: 4400, day: today(), reason: "Freight" });
    await s.owner("changeBalance", { requestId: uuid(), supplierId, amount: -4400, day: today(), reason: "Freight" });
    const [now, then] = [await day(), await day(y)], sums = (d: typeof now) => ({ ...d, tabs: Object.values(d.tabs).map((t) => [t.in, t.out, t.lines]) });
    expect([sums(now), sums(then)]).toEqual([sums(before), sums(old)]);
    expect(now.tabs.upi.cross).toHaveLength(before.tabs.upi.cross.length + 1);
    expect(then.tabs.upi.cross).toMatchObject([...old.tabs.upi.cross, { amount: 700, name: expect.stringContaining("paid Sagar Ply") }]);
    expect(await reader(s)((c) => q.directPayments(c, y))).toMatchObject([{ day: y, amount: 700 }]);
    expect((await reader(s)((c) => q.directPayments(c, today()))).filter((r) => r.customerId === id)).toHaveLength(2); // typed in today counts too
    expect((await reader(s)((c) => q.payments(c, "in", today()))).filter((p) => p.customerId === id)).toEqual([]);
    expect((await reader(s)((c) => gstReport(c, today().slice(0, 7)))).sales.bills).toBe((await s.db("select 1 from bills where status = 'ok'")).length);
    await s.owner("cancelAdjustment", { id: x, reason: "Wrong amount" });
    const back = await day();
    expect(back.tabs.upi.cross.pop()).toMatchObject({ off: true, subject: null });
    expect(back).toEqual(before);
    expect((await reader(s)((c) => q.directPayments(c, today()))).find((r) => r.id === x)).toMatchObject({ status: "cancelled", cancelReason: "Wrong amount" });
  });
});

describe("a balance changed without money", () => {
  const change = (more: object) => ({ requestId: uuid(), amount: 2500, day: today(), reason: "Freight", ...more });

  it("goes up or down for a party or a supplier, once per request", async () => {
    const id = await party({ opening: 10000 }), due = await s.due(supplierId);
    const up = change({ customerId: id }), [a, b] = await Promise.all([s.owner("changeBalance", up), s.owner("changeBalance", up)]);
    expect(a).toEqual(b);
    expect(await s.owes(id)).toBe(12500);
    await s.owner("changeBalance", change({ customerId: id, amount: -13000 }));
    expect(await s.owes(id)).toBe(-500);
    const { id: x } = await s.owner("changeBalance", change({ supplierId, amount: 700 })), { id: y } = await s.owner("changeBalance", change({ supplierId, amount: -200 }));
    expect(await s.due(supplierId)).toBe(due + 500);
    expect((await s.db<{ summary: string }>("select summary from change_log where subject_id = any($1) order by seq", [[a.id, x, y]])).map((r) => r.summary)).toEqual([
      expect.stringMatching(/^What Party .* owes went up by ₹25 without money: Freight$/), "What the shop owes Sagar Ply went up by ₹7 without money: Freight", "What the shop owes Sagar Ply went down by ₹2 without money: Freight"]);
    for (const adj of [x, y]) await s.owner("cancelAdjustment", { id: adj, reason: "Wrong amount" });
    expect(await s.due(supplierId)).toBe(due);
  });

  it("is only for the owner, even when a worker may pay out", async () => {
    const id = await party();
    for (const w of [s.worker, payer]) await expect(w("changeBalance", change({ customerId: id }))).rejects.toThrow(/Only the owner/);
    expect(await s.owes(id)).toBe(0);
  });

  it("needs one name, an amount, a reason and a day that has come", async () => {
    const id = await party(), n = await count(), go = (more: object) => s.owner("changeBalance", change({ customerId: id, ...more }));
    await expect(go({ supplierId })).rejects.toThrow(/name again/);
    await expect(go({ customerId: null })).rejects.toThrow(/name again/);
    await expect(go({ customerId: uuid() })).rejects.toThrow(/name again/);
    await expect(go({ customerId: null, supplierId: uuid() })).rejects.toThrow(/name again/);
    for (const amount of [0, 0.5, 1e12, -1e12]) await expect(go({ amount }), String(amount)).rejects.toThrow();
    for (const reason of ["", "  a "]) await expect(go({ reason })).rejects.toThrow(/Say why/);
    await expect(go({ day: addDays(today(), 1) })).rejects.toThrow(/future/);
    await expect(go({ day: "1999-12-31" })).rejects.toThrow(/Check the date/);
    expect([await s.owes(id), await count()]).toEqual([0, n]);
  });

  it("ages from its own date, and the credit limit sees it", async () => {
    const id = await party({ creditLimit: 10000 });
    await s.owner("changeBalance", change({ customerId: id, amount: 5000, day: addDays(today(), -45) }));
    expect(await age(id)).toEqual({ b30: 0, b60: 5000, b90: 0, older: 0 });
    expect((await s.worker("saveBill", { requestId: uuid(), customerId: id, lines: [s.hinges(1)] })).needsOk![0]).toMatch(/would owe ₹103/);
    await s.owner("changeBalance", change({ customerId: id, amount: -5000 }));
    await sell(s.worker, { customerId: id, lines: [s.hinges(1)] });
  });

  it("brings the old dues back with their old age when a lower balance is cancelled", async () => {
    const id = await party({ opening: 100000, openingDate: addDays(today(), -100) });
    await sell(s.owner, { customerId: id, lines: [s.hinges(1)] });
    const was = await age(id), { id: x } = await s.owner("changeBalance", change({ customerId: id, amount: -40000 }));
    expect(await age(id)).toMatchObject({ older: 60000, b30: 5300 });
    await s.owner("cancelAdjustment", { id: x, reason: "Wrong amount" });
    expect(await age(id)).toEqual(was);
  });

  it("leaves the old dues as they were when a higher balance is cancelled", async () => {
    const id = await party({ opening: 100000, openingDate: addDays(today(), -100) });
    const was = await age(id), { id: x } = await s.owner("changeBalance", change({ customerId: id, amount: 40000 }));
    expect(await age(id)).toMatchObject({ older: 100000, b30: 40000 });
    await s.owner("cancelAdjustment", { id: x, reason: "Wrong amount" });
    expect(await s.owes(id)).toBe(100000);
    expect(await age(id)).toEqual(was);
  });
});

it("the account, the supplier's page and the statement tell all of it", async () => {
  const id = await party({ opening: 100000, openingDate: addDays(today(), -10) });
  await s.owner("saveDirect", { requestId: uuid(), customerId: id, supplierId, amount: 30000, day: today(), note: "Cheque 12" });
  const { id: x } = await s.owner("saveDirect", { requestId: uuid(), customerId: id, supplierId, amount: 1000, day: today() });
  const { id: y } = await s.owner("changeBalance", { requestId: uuid(), customerId: id, amount: 2500, day: today(), reason: "Tempo to site" });
  await s.owner("changeBalance", { requestId: uuid(), customerId: id, amount: -500, day: today(), reason: "Small difference" });
  await s.owner("cancelAdjustment", { id: x, reason: "Entered twice" });
  await s.owner("cancelAdjustment", { id: y, reason: "Entered twice" });
  const a = (await reader(s)((c) => q.account(c, id)))!;
  expect(a.rows.map((r) => [r.kind, r.amount, r.after])).toEqual([["opening", 100000, 100000], ["direct", -30000, 70000], ["direct", -1000, 69000], ["change", 2500, 71500], ["change", -500, 71000], ["adjustment_cancel", 1000, 72000], ["adjustment_cancel", -2500, 69500]]);
  expect(a.rows.map((r) => r.adjustmentStatus)).toEqual([null, "ok", "cancelled", "cancelled", "ok", "cancelled", "cancelled"]);
  expect(a.rows[1]).toMatchObject({ supplier: "Sagar Ply", note: "Cheque 12" });
  const { all } = await written(() => reader(s)(async (c) => statementPdf(await q.shop(c), a, addDays(today(), -5), today())));
  for (const text of ["Paid directly to Sagar Ply. Cheque 12", "Balance changed. Tempo to site", "Balance changed. Small difference", "Direct payment or balance change cancelled"]) expect(all).toContain(text);
  expect(all).toMatch(/Owed before this\n\n\n1,000.00/);
  expect(all).toMatch(/To pay\n\n\n695.00/);
  const mine = (await reader(s)((c) => q.supplierPage(c, supplierId)))!.entries.filter((e) => e.customer === a.customer.name);
  expect(mine.map((e) => [e.kind, e.amount])).toEqual([["adjustment_cancel", 1000], ["direct", -1000], ["direct", -30000]]);
});
