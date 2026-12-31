import { beforeAll, describe, expect, it } from "vitest";
import { addDays, today } from "@/lib/dates";
import { makeCtx, type Ctx } from "@/server/context";
import { inBusiness } from "@/server/db";
import { figures, leftOut, money, NEEDS, owes, stockToActOn, topItems, topParties, trend, type Ask } from "@/server/reports";
import { asAdmin, oldBill, openShop, reader, sell, uuid, type Shop } from "./shop";

const cash = (amount: number) => [{ method: "cash" as const, amount }];
const all: Ask = { from: "2024-01-01", to: "2024-12-31", type: null, items: [] };
const may: Ask = { ...all, from: "2024-05-01", to: "2024-05-31" };

describe("sales reports", () => {
  let s: Shop, read: ReturnType<typeof reader>, glue: string;
  const on = (day: string, lines: ReturnType<Shop["sheets"]>[], more: object = {}) => sell(s.owner, { customerId: s.ramesh, billDate: day, lines, ownerOk: true, ...more });
  beforeAll(async () => {
    s = await openShop();
    read = reader(s);
    const g = await s.product({ name: "Glue", word: "tub", rate: 50000, gstBp: 0, opening: 100 });
    glue = g.id;
    await asAdmin((tx) => tx.many("update customers set credit_limit = 9000000000 where business_id = $1", [s.businessId]));
    const supplier = (await s.owner("saveSupplier", { name: "Timber" })).id;
    // Before any purchase rate is known
    await on("2024-04-10", [s.sheets(2), s.hinges(10)], { freight: 5000 }); // 2 x 32 sq ft x 110 = 7,040 and 450
    await s.owner("savePurchase", { requestId: uuid(), supplierId: supplier, receivedOn: "2024-04-20", items: [{ stockItemId: s.ply.items[0], qty: 10, cost: 9000 }] });
    await on("2024-05-02", [s.sheets(1)], { saleType: "wholesale" }); // 3,520, cost 2,880
    const back = await on("2024-05-20", [s.sheets(3), s.hinges(4)]); // 10,560 and 180
    await on("2024-05-21", [{ productId: glue, stockItemId: g.items[0], qty: 3, rate: 50000 }], { customerId: null, payments: cash(150000) }); // 1,500
    const [line] = await s.db<{ id: string }>("select id from bill_items where bill_id = $1 and line_no = 1", [back.id]);
    await s.owner("returnItems", { requestId: uuid(), billId: back.id, items: [{ billItemId: line.id, qty: 1 }], restock: true, settle: "balance" });
    await asAdmin((tx) => tx.many("update credit_notes set note_date = '2024-06-03' where bill_id = $1", [back.id]));
    const gone = await sell(s.owner, { customerId: s.ramesh, lines: [s.hinges(50)], ownerOk: true });
    await s.owner("cancelBill", { id: gone.id, reason: "Mistake", money: "undo" });
    await asAdmin((tx) => tx.many("update bills set bill_date = '2024-05-22' where id = $1", [gone.id]));
    // Old dues that came in as a bill
    const dues = await asAdmin((tx) => oldBill(tx, s, { customerId: s.haryana, number: "OLD/DOORS/1", fy: "OLD", seq: 1, day: "2024-05-15", qty: 1000, rate: 100000, account: true }));
    await asAdmin((tx) => tx.many("update bills set opening_dues = true where id = $1", [dues.id]));
  });

  it("adds up goods before GST, takes returns off on their own day, and leaves out cancelled bills and old dues", async () => {
    const t = await read((c) => trend(c, all, "month"));
    expect(t.bars.map((b) => b.amount).slice(3, 6)).toEqual([749000, 352000 + 1056000 + 18000 + 150000, -352000]);
    expect(t.bars).toHaveLength(12);
    expect(t.amount).toBe(t.bars.reduce((a, b) => a + b.amount, 0));
    expect(t.first).toBe("2024-04-10");
    expect(await read((c) => leftOut(c, all))).toMatchObject({ n: 1 });
  });
  it("matches the bills and returns themselves, with GST, freight and rounding", async () => {
    const f = await read((c) => figures(c, all));
    const [b] = await s.db<{ t: number }>("select ((select sum(total) from bills where status = 'ok' and not opening_dues) - (select sum(total) from credit_notes))::bigint as t");
    expect([f.bills, f.total]).toEqual([4, b.t]);
  });
  it("never adds different units together, and gives sheets as a count and as an area", async () => {
    const t = await read((c) => trend(c, all, "year"));
    expect(t.qty).toEqual({ sqft: 160, sheet: 5, piece: 14, tub: 3 });
    expect(t.units[0]).toBe("sqft");
    expect(t.bars.map((b) => b.key)).toEqual(["23-24", "24-25"]);
  });
  it("shows only the chosen items, or only retail or wholesale", async () => {
    expect((await read((c) => trend(c, { ...all, items: [glue, s.hinge.id] }, "month"))).qty).toEqual({ piece: 14, tub: 3 });
    expect((await read((c) => trend(c, { ...all, type: "wholesale" }, "month"))).amount).toBe(352000);
  });
  it("works out profit only where the purchase rate was known", async () => {
    const t = await read((c) => trend(c, all, "month"));
    // April had no rate yet. 1 + 3 - 1 sheets at 110 less 90
    expect([t.known, t.profit]).toEqual([3 * 32 * 11000, 3 * 32 * 2000]);
  });
  it("compares only with a period the shop has bills for from its start", async () => {
    expect((await read((c) => trend(c, may, "day"))).was).toBeNull(); // the first bill is inside the period before
    const later: Ask = { ...all, from: "2024-05-21", to: "2024-06-20" };
    const t = await read((c) => trend(c, later, "day"));
    expect(t.was).toMatchObject({ amount: 352000 + 1056000 + 18000, qty: { sheet: 4, piece: 4 } });
  });
  it("lists the best items by amount, quantity in one unit, and profit, adding up to the total", async () => {
    const by = (sort: string) => read((c) => topItems(c, all, sort));
    const amount = await by("amount"), t = await read((c) => trend(c, all, "month"));
    expect(amount.rows.map((r) => r.name)).toEqual(["BWP ply 18 mm", "Glue", "SS hinge"]);
    expect(amount.rows.reduce((a, r) => a + r.amount, 0)).toBe(t.amount);
    expect((await by("piece")).rows.map((r) => [r.name, r.qty])).toEqual([["SS hinge", 14]]);
    expect((await by("sqft")).rows.map((r) => r.area)).toEqual([160]);
    expect((await by("profit")).rows.map((r) => r.profit)).toEqual([3 * 32 * 2000]);
    const later = await read((c) => topItems(c, { ...all, from: "2024-05-21", to: "2024-06-20" }, "amount"));
    expect(later.rows).toMatchObject([{ name: "Glue", was: 0 }]);
  });
  it("lists parties by what they bought, and those who buy less", async () => {
    const t = await read((c) => trend(c, all, "month")), p = await read((c) => topParties(c, all, false));
    expect(p.rows.map((r) => [r.name, r.bills])).toEqual([["Ramesh", 3], ["Walk-in", 1]]);
    expect(p.rows.reduce((a, r) => a + r.amount, 0)).toBe(t.amount);
    const later: Ask = { ...all, from: "2024-05-21", to: "2024-06-20" };
    expect((await read((c) => topParties(c, later, true))).rows).toMatchObject([{ name: "Ramesh", amount: -352000, was: 1426000 }]);
    expect(await read((c) => topParties(c, may, true))).toEqual({ rows: [], compared: false });
  });
  it("is for the owner only", async () => {
    for (const work of [(c: Ctx) => trend(c, all, "month"), (c: Ctx) => figures(c, all), (c: Ctx) => topItems(c, all, "amount"), (c: Ctx) => topParties(c, all, false), (c: Ctx) => money(c, all, "month"), owes, stockToActOn, (c: Ctx) => leftOut(c, all)])
      await expect(read<unknown>(work, s.workerId)).rejects.toThrow("owner only");
  });
  it("counts money by day and way, without cancelled payments", async () => {
    await s.owner("savePayments", { requestId: uuid(), direction: "in", lines: [{ customerId: s.ramesh, amount: 100000, method: "upi", paidOn: "2024-05-05", note: "" }, { customerId: s.ramesh, amount: 7000, method: "cheque", paidOn: "2024-05-06", note: "" }] });
    const [{ id }] = await s.db<{ id: string }>("select id from payments where method = 'cheque'");
    await s.owner("cancelPayment", { id, reason: "Bounced" });
    const m = await read((c) => money(c, may, "month"));
    expect([m.in, m.out, m.bars.length]).toEqual([250000, 0, 1]);
    expect(m.methods.filter((x) => x.in)).toEqual([{ method: "cash", in: 150000, out: 0 }, { method: "upi", in: 100000, out: 0 }]);
  });
  it("splits what is owed by age, old dues too, and the parts add up to the balances", async () => {
    const o = await read(owes), [{ sum }] = await s.db<{ sum: number }>("select sum(balance)::bigint as sum from customers where balance > 0");
    expect(o.total).toBe(sum);
    expect(o.groups.map((g) => g.parties)).toEqual([0, 0, 0, 2]);
    expect((await read((c) => figures(c, all))).owed).toBe(sum);
  });
});

describe("stock to act on", () => {
  const at = async <T>(s: Shop, work: (c: Ctx) => Promise<T>) => inBusiness(s.businessId, async (tx) => work(makeCtx(tx, s.businessId, await s.load((await tx.one("select id from users where role = 'owner'")).id))));
  const now = today();
  it("says nothing until there are enough days with bills, then finds what runs out and what nobody buys", async () => {
    const s = await openShop();
    await asAdmin((tx) => tx.many("update customers set credit_limit = 9000000000 where business_id = $1", [s.businessId]));
    const still = await s.product({ name: "Old handle", opening: 7 }), fresh = await s.product({ name: "New handle", opening: 7 });
    await asAdmin((tx) => tx.many("update products set created_at = now() - interval '200 days' where business_id = $1 and id <> $2", [s.businessId, fresh.id]));
    const day = (ago: number) => sell(s.owner, { customerId: s.ramesh, billDate: addDays(now, -ago), lines: [s.hinges(10)], ownerOk: true });
    await day(300);
    for (const ago of [20, 10, 0]) await day(ago);
    expect(await at(s, stockToActOn)).toEqual({ billing: 21, out: null, unsold: null });
    for (const ago of [30, 40, 50]) await day(ago);
    const some = await at(s, stockToActOn);
    expect([some.billing, some.unsold]).toEqual([51, null]);
    // 60 sold in 51 days, 30 left
    expect(some.out).toEqual([]);
    await sell(s.owner, { customerId: s.ramesh, lines: [s.hinges(25)], ownerOk: true });
    expect((await at(s, stockToActOn)).out).toMatchObject([{ name: "SS hinge", qty: 5, days: 3 }]);
    for (const ago of [60, 70, 80, 90]) await day(ago);
    const full = await at(s, stockToActOn);
    expect(full.billing).toBeGreaterThanOrEqual(NEEDS.unsold);
    // Both sizes of ply and the old handle. The new one has had no chance yet
    expect(full.unsold!.map((u) => u.name).sort()).toEqual(["BWP ply 18 mm", "BWP ply 18 mm", "Old handle"]);
    expect(full.unsold!.every((u) => u.last === null)).toBe(true);
    expect(still.id).toBeTruthy();
  });
});

describe("old door dues", () => {
  it("are marked by their number when the database is brought up to date", async () => {
    const { readFileSync } = await import("node:fs");
    const s = await openShop(), sql = readFileSync("db/migrations/0006_opening_dues.sql", "utf8");
    const door = await asAdmin((tx) => oldBill(tx, s, { customerId: s.ramesh, number: "OLD/DOORS/7", fy: "OLD", seq: 1, day: "2024-05-15", qty: 1, rate: 100 }));
    const real = await asAdmin((tx) => oldBill(tx, s, { customerId: s.ramesh, number: "OLD/7", fy: "OLD", seq: 2, day: "2024-05-15", qty: 1, rate: 100 }));
    await asAdmin((tx) => tx.many(sql.slice(sql.indexOf("update bills"))));
    expect(await s.db("select id from bills where opening_dues")).toEqual([{ id: door.id }]);
    expect(real.id).not.toBe(door.id);
  });
});
