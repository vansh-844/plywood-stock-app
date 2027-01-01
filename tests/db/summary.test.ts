import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addDays, today } from "@/lib/dates";
import * as q from "@/server/queries";
import { entryFacts, myExpenses, summary, toCheck, type Tab } from "@/server/summary";
import { asAdmin, booksAreRight, openShop, reader, sell, tick, uuid, type Shop } from "./shop";

let s: Shop;
const T = today(), Y = addDays(T, -1);
beforeEach(async () => void (s = await openShop()));
afterEach(async () => expect(await booksAreRight()).toEqual([]));

const see = (d = T) => reader(s)((c) => summary(c, d));
const facts = () => reader(s)(entryFacts);
type Entry = Parameters<typeof s.owner<"saveEntry">>[1];
const add = (e: Omit<Entry, "requestId">, who = s.owner) => who("saveEntry", { requestId: uuid(), ...e });
const line = async (tab: Tab, name: string | RegExp, d = T) => { const t = (await see(d)).tabs[tab]; return [...t.lines, ...t.cross, ...t.earlier].find((l) => (typeof name === "string" ? l.name === name : name.test(l.name))); };
const close = (d: string, more = {}) => s.owner("closeDay", { day: d, counted: 100000, openingCash: 100000, ...more });
const cheque = async (amount: number, paidOn = T, note = "004512") => (await s.owner("savePayments", { requestId: uuid(), direction: "in", lines: [{ customerId: s.ramesh, amount, method: "cheque", paidOn, note }] })).payments[0].id;

describe("entries", () => {
  it("puts each in the tab its money came from, and the drawer follows", async () => {
    await add({ kind: "expense", what: "Tea", amount: 18000 }, s.worker);
    await add({ kind: "expense", what: "Petrol", amount: 50000, method: "upi" });
    await add({ kind: "family", what: "Amit", amount: 20000, method: "bank" });
    await add({ kind: "home", amount: 30000 });
    await add({ kind: "home", direction: "in", amount: 10000 });
    await add({ kind: "bank", amount: 7000 });
    const d = await see();
    expect(d.tabs.cash.lines.map((l) => [l.name, l.amount])).toEqual([["Opening balance", 0], ["Tea", -18000], ["Taken home", -30000], ["Brought back from home", 10000], ["Cash put in the bank", -7000]]);
    expect(d.tabs.upi.lines.map((l) => [l.name, l.amount])).toEqual([["Petrol", -50000]]);
    expect(d.tabs.bank.lines.map((l) => [l.name, l.amount])).toEqual([["Family, Amit", -20000], ["Cash put in the bank", 7000]]);
    expect(d.drawer).toBe(-18000 - 30000 + 10000 - 7000);
    expect((await facts()).home).toBe(20000);
    expect((await facts()).family).toEqual(["Amit", "Dad"]);
  });

  it("saves one entry however often it is sent", async () => {
    const e = { requestId: uuid(), kind: "expense" as const, what: "Tea", amount: 1000 };
    const r = await Promise.all([1, 2, 3].map(() => s.worker("saveEntry", e)));
    expect(new Set(r.map((x) => x.id)).size).toBe(1);
    expect(await s.db("select 1 from cash_entries")).toHaveLength(1);
  });

  it("lets a worker write expenses for today only, and see and cancel only their own", async () => {
    for (const e of [{ kind: "family" as const, what: "Amit" }, { kind: "home" as const }, { kind: "bank" as const }, { kind: "advance" as const, newStaff: "Raju" }, { kind: "expense" as const, what: "Tea", day: Y }])
      await expect(add({ amount: 100, ...e }, s.worker), e.kind).rejects.toThrow(/Only the owner/);
    const mine = await add({ kind: "expense", what: "Tea", amount: 100 }, s.worker), dads = await add({ kind: "expense", what: "Tools", amount: 200 });
    expect((await reader(s)(myExpenses, s.workerId)).map((x) => x.id)).toEqual([mine.id]);
    await expect(s.worker("cancelEntry", { id: dads.id })).rejects.toThrow(/Only the owner/);
    await expect(s.worker("tickEntry", { day: T, tab: "cash", subject: `e:${mine.id}`, checked: true })).rejects.toThrow(/Only the owner/);
    await s.worker("cancelEntry", { id: mine.id });
    await expect(s.worker("cancelEntry", { id: mine.id })).rejects.toThrow(/already/);
    expect(await line("cash", "Tea")).toMatchObject({ off: true, subject: null });
    expect((await see()).drawer).toBe(-200);
  });

  it("cuts the whole advance from the salary, and what is left over stays open", async () => {
    const raju = async () => (await facts()).staff.find((x) => x.name === "Raju")!;
    const first = await add({ kind: "advance", newStaff: "Raju", amount: 200000 });
    await expect(add({ kind: "advance", newStaff: "raju", amount: 1 })).rejects.toThrow(/already on the list/);
    const { id: staffId } = await raju();
    await expect(add({ kind: "salary", staffId, amount: 1500000 })).rejects.toThrow(/has changed/);
    await add({ kind: "salary", staffId, amount: 1500000, cut: 200000 });
    expect(await line("cash", "Salary, Raju")).toMatchObject({ amount: -1300000, sub: expect.stringContaining("₹15,000 less ₹2,000 advance") });
    expect(await raju()).toMatchObject({ advance: 0, salary: 1500000 });
    await expect(s.owner("cancelEntry", { id: first.id })).rejects.toThrow(/Cancel the salary first/);
    await add({ kind: "advance", staffId, amount: 500000 });
    await add({ kind: "salary", staffId, amount: 300000, cut: 300000 });
    expect((await raju()).advance).toBe(200000);
    await expect(s.owner("saveStaff", { id: staffId, name: "Raju", active: false })).rejects.toThrow(/₹2,000 of advance open/);
  });

  it("has every worker on the staff list, with the name kept the same", async () => {
    expect((await facts()).staff).toMatchObject([{ name: "Suresh", signsIn: true, advance: 0, salary: null }]);
    await s.owner("saveWorker", { id: s.workerId, name: "Suresh K", maxDiscountBp: 500 });
    expect((await facts()).staff.map((x) => x.name)).toEqual(["Suresh K"]);
  });

  it("never brings back more than is at home", async () => {
    await expect(add({ kind: "home", direction: "in", amount: 1 })).rejects.toThrow("Only ₹0 is at home");
    const { id } = await add({ kind: "home", amount: 5000 });
    await add({ kind: "home", direction: "in", amount: 4000 });
    await expect(s.owner("cancelEntry", { id })).rejects.toThrow(/already brought back/);
  });
});

describe("the lists", () => {
  it("folds small bills into one line, whose tick goes when another bill comes", async () => {
    await sell(s.worker, { customerId: null, lines: [s.hinges(10)], payments: [{ method: "cash", amount: 53100 }] });
    await sell(s.worker, { customerId: null, lines: [s.hinges(10)], payments: [{ method: "upi", amount: 53100 }] });
    await sell(s.owner, { saleType: "wholesale", customerId: s.ramesh, lines: [s.hinges(10)], payments: [{ method: "cash", amount: 10000 }] });
    expect((await see()).tabs.cash.lines.map((l) => [l.name, l.amount])).toEqual([["Opening balance", 0], ["Retail, 1 bill", 53100], ["Ramesh", 10000]]);
    await tick(s, T);
    expect((await line("cash", /^Retail/))!.checked).toBe(true);
    const wrong = await sell(s.worker, { customerId: null, lines: [s.hinges(1)], payments: [{ method: "cash", amount: 5300 }] });
    expect(await line("cash", "Retail, 2 bills")).toMatchObject({ checked: false, amount: 58400 });
    await s.worker("cancelBill", { id: wrong.id, reason: "Mistake", money: "undo" });
    expect(await line("cash", "Retail, 1 bill")).toMatchObject({ checked: true });
    const d = await see();
    expect(d.tabs.cash.lines.filter((l) => l.off)).toMatchObject([{ amount: 5300, subject: null }]);
    expect(d.drawer).toBe(63100);
  });

  it("refuses a tick for what is not on the list, and for another shop's line", async () => {
    const other = await openShop(), { id } = await other.owner("saveEntry", { requestId: uuid(), kind: "expense", what: "Tea", amount: 1 });
    for (const subject of [`e:${id}`, "open:2020-01-01:0", "x"]) await expect(s.owner("tickEntry", { day: T, tab: "cash", subject, checked: true })).rejects.toThrow(/has changed/);
    await expect(s.owner("cancelEntry", { id })).rejects.toThrow(/not found/);
    expect(await s.db("select 1 from day_checks")).toEqual([]);
  });

  it("takes money of an earlier day back on the day it was cancelled", async () => {
    const { payments: [p] } = await s.owner("savePayments", { requestId: uuid(), direction: "in", lines: [{ customerId: s.ramesh, amount: 9000, method: "cash", paidOn: Y }] });
    const { id } = await add({ kind: "expense", what: "Tools", amount: 2000, day: Y });
    await s.owner("cancelPayment", { id: p.id, reason: "Mistake" });
    await s.owner("cancelEntry", { id });
    expect((await see(Y)).drawer).toBe(7000);
    expect((await see()).tabs.cash.lines.slice(1).map((l) => [l.name, l.amount, !!l.subject])).toEqual([["Ramesh", -9000, true], ["Tools", 2000, true]]);
  });
});

describe("closing", () => {
  it("needs every cash tick, and the rest ticked or left for tomorrow", async () => {
    await add({ kind: "expense", what: "Tea", amount: 1000, day: Y });
    await s.owner("savePayments", { requestId: uuid(), direction: "in", lines: [{ customerId: s.ramesh, amount: 7000, method: "upi", paidOn: Y }, { customerId: s.ramesh, amount: 8000, method: "bank", paidOn: Y }] });
    await expect(close(Y)).rejects.toThrow(/cash entries first/);
    await tick(s, Y, ["cash", "bank"]);
    await expect(close(Y)).rejects.toThrow(/leave it for tomorrow/);
    await expect(close(Y, { leave: true, openingCash: null })).rejects.toThrow(/at the start/);
    expect(await close(Y, { leave: true })).toEqual({ expected: 99000, difference: 1000 });
    await expect(close(Y)).rejects.toThrow(/already closed/);
    expect((await reader(s)((c) => q.day(c, Y))).closing).toMatchObject({ entries: 4, unchecked: 1, left: 100000 });
    expect((await see(Y)).tabs.cash.lines[0]).toMatchObject({ amount: 100000, checked: true }); // ticked before its amount was known

    // The one that was left is on the next day's list, in no total. The closed day keeps its ticks
    const now = await see();
    expect([now.start, now.tabs.upi.in, now.tabs.upi.earlier.map((l) => [l.name, l.amount, l.checked]), now.tabs.bank.earlier]).toEqual([100000, 0, [["Ramesh", 7000, false]], []]);
    await tick(s, T);
    expect((await see()).tabs.upi.earlier[0].checked).toBe(true);
    expect((await see(Y)).tabs.upi.lines[0].checked).toBe(false);
    await expect(s.owner("tickEntry", { day: Y, tab: "upi", subject: now.tabs.upi.earlier[0].subject!, checked: true })).rejects.toThrow(/ticks are fixed/);
    await expect(add({ kind: "expense", what: "Tea", amount: 1, day: Y })).rejects.toThrow(/day is closed/);
  });

  it("asks for nothing from before the first day that was checked this way", async () => {
    await s.owner("savePayments", { requestId: uuid(), direction: "in", lines: [{ customerId: s.ramesh, amount: 7000, method: "upi", paidOn: addDays(T, -9) }] });
    await asAdmin((tx) => tx.many("insert into day_closings (business_id, day, opening_cash, expected, counted, left_in_drawer, closed_by) select $1, $2, 0, 0, 500, 500, id from users where business_id = $1 and role = 'owner'", [s.businessId, addDays(T, -5)]));
    await tick(s, Y);
    await close(Y);
    expect((await see()).tabs.upi.earlier).toEqual([]);
  });
});

describe("cheques", () => {
  const both = async () => { const t = (await see()).tabs.bank; return [...t.lines, ...t.earlier]; };

  it("are looked at every day until they are seen in the bank", async () => {
    const id = await cheque(45000, Y);
    await tick(s, Y);
    await close(Y);
    expect(await both()).toMatchObject([{ name: "Ramesh", checked: false, cheque: { id, at: "hand" }, sub: expect.stringMatching(/^Cheque 004512. Taken /) }]);
    await tick(s, T);
    expect((await both())[0].checked).toBe(true);
    await s.owner("moveCheque", { id, to: "bank" });
    expect((await both())[0]).toMatchObject({ checked: false, cheque: { at: "bank" }, sub: "Cheque 004512. Put in the bank today" });
    await tick(s, T);
    await s.owner("moveCheque", { id, to: "hand" });
    await s.owner("moveCheque", { id, to: "bank" });
    expect((await both())[0].checked).toBe(false);
    expect((await see()).tabs.bank).toMatchObject({ in: 0, out: 0 }); // counted yesterday
    await expect(s.worker("moveCheque", { id, to: "hand" })).rejects.toThrow(/Only the owner/);
  });

  it("bring the dues back when they bounce", async () => {
    const id = await cheque(45000, Y), owes = await s.owes(s.ramesh), fresh = await cheque(5000);
    await s.owner("cancelPayment", { id, reason: "Cheque bounced" });
    await s.owner("cancelPayment", { id: fresh, reason: "Cheque bounced" });
    expect(await s.owes(s.ramesh)).toBe(owes + 45000);
    const t = (await see()).tabs.bank;
    expect(t).toMatchObject({ in: 0, out: 45000, earlier: [] });
    expect(toCheck(t)).toEqual([]);
    await expect(s.owner("moveCheque", { id, to: "bank" })).rejects.toThrow(/was cancelled/);
  });
});

describe("a bill paid to our supplier", () => {
  const verma = async () => (await s.owner("saveSupplier", { name: "Verma Plywood", opening: 900000 })).id;
  const bill = (supplierId: string, amount: number, more = {}) => ({ customerId: null, lines: [s.hinges(10)], supplierPaid: { supplierId, amount, note: "UPI" }, ...more });

  it("counts as paid, lowers what the shop owes, and puts nothing in the drawer", async () => {
    const id = await verma(), b = await sell(s.worker, bill(id, 53100));
    expect([b.paid, b.credit, await s.due(id)]).toEqual([53100, 0, 846900]);
    const d = await see();
    expect([d.drawer, d.tabs.upi.in, d.tabs.upi.cross.map((l) => [l.name, l.amount, l.sub])]).toEqual([0, 0, [["Walk-in paid Verma Plywood", 53100, `Bill ${b.number}, UPI`]]]);
    const [a] = await s.db<{ id: string }>("select id from adjustments");
    await expect(s.owner("cancelAdjustment", { id: a.id, reason: "Mistake" })).rejects.toThrow(/Cancel the bill instead/);
    expect((await reader(s)((c) => q.supplierPage(c, id)))!.entries[0]).toMatchObject({ kind: "direct", customer: "a walk-in" });
    await s.owner("cancelBill", { id: b.id, reason: "Mistake", money: "undo" });
    expect(await s.due(id)).toBe(900000);
    expect((await see()).tabs.upi.cross).toMatchObject([{ off: true, subject: null }]);
  });

  it("can be a part, with the rest in cash or on credit", async () => {
    const id = await verma();
    const b = await sell(s.worker, bill(id, 50000, { payments: [{ method: "cash", amount: 5000 }] }));
    expect([b.paid, b.change, (await see()).drawer]).toEqual([53100, 1900, 3100]);
    const c = await sell(s.owner, bill(id, 50000, { customerId: s.ramesh }));
    expect([c.paid, c.credit, await s.owes(s.ramesh)]).toEqual([50000, 3100, 3100]);
    expect((await reader(s)((x) => q.account(x, s.ramesh)))!.aged.b30).toBe(3100);
    await s.owner("cancelBill", { id: c.id, reason: "Mistake", money: "undo" });
    expect([await s.owes(s.ramesh), await s.due(id)]).toEqual([0, 850000]);
    const k = await sell(s.owner, bill(id, 53100, { customerId: s.ramesh }));
    await s.owner("cancelBill", { id: k.id, reason: "Mistake", money: "keep" });
    expect([await s.owes(s.ramesh), await s.due(id)]).toEqual([-53100, 796900]);
  });

  it("is never more than the bill, and leaves no credit for a walk-in", async () => {
    const id = await verma();
    await expect(sell(s.owner, bill(id, 53200))).rejects.toThrow(/more than the bill/);
    await expect(sell(s.owner, bill(id, 50000))).rejects.toThrow(/is not paid/);
    await expect(sell(s.owner, bill(uuid(), 53100))).rejects.toThrow(/supplier again/);
    expect(await s.due(id)).toBe(900000);
  });
});
