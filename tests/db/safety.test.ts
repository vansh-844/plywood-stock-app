import { beforeAll, describe, expect, it } from "vitest";
import { today } from "@/lib/dates";
import { addDevice, addSession, checkUserSecret, findSession } from "@/server/auth";
import { inBusiness } from "@/server/db";
import { asAdmin, openShop, sell, uuid, type Shop } from "./shop";

let a: Shop, b: Shop;
beforeAll(async () => {
  [a, b] = await Promise.all([openShop(), openShop()]);
  const { id: supplierId } = await b.owner("saveSupplier", { name: "Theirs" });
  await b.owner("savePurchase", { requestId: uuid(), supplierId, receivedOn: today(), items: [{ stockItemId: b.ply.items[0], qty: 1, cost: 100 }] });
  await b.owner("saveDriver", { name: "Raju", vehicle: "DL1LX4521" });
  await sell(b.owner, { customerId: b.ramesh, lines: [b.hinges(1)], payments: [{ method: "cash", amount: 100 }] });
});

describe("one business never sees another", () => {
  it("every table has row-level security, and the app's login cannot step around it", async () => {
    const open = await asAdmin((tx) => tx.many(
      `select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
         and (not c.relrowsecurity or (c.relname not in ('schema_migrations', 'admins', 'admin_sessions') and not exists (select 1 from pg_policy p where p.polrelid = c.oid)))`));
    expect(open).toEqual([]);
    const loose = await asAdmin((tx) => tx.many(
      `select table_name from information_schema.tables t where table_schema = 'public' and table_type = 'BASE TABLE' and table_name not in ('businesses', 'schema_migrations', 'system_status', 'admins', 'admin_sessions')
         and not exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = t.table_name and c.column_name = 'business_id' and c.is_nullable = 'NO')`));
    expect(loose).toEqual([]);
    expect(await asAdmin((tx) => tx.one("select rolsuper, rolbypassrls from pg_roles where rolname = 'shop_app'"))).toEqual({ rolsuper: false, rolbypassrls: false });
  });

  it("shows only its own rows in every table, and none without a business", async () => {
    const tables = (await asAdmin((tx) => tx.many<{ t: string }>("select distinct table_name as t from information_schema.columns where table_schema = 'public' and column_name = 'business_id'"))).map((r) => r.t);
    expect(tables.length).toBeGreaterThan(20);
    for (const t of tables) {
      expect((await a.db<{ n: number }>(`select count(*) as n from ${t} where business_id <> $1`, [a.businessId]))[0].n, t).toBe(0);
      expect((await inBusiness(null, (tx) => tx.one(`select count(*) as n from ${t}`))).n, t).toBe(0);
    }
    expect(await a.db("select id from businesses")).toHaveLength(1);
  });

  it("refuses another business's customer, item, bill or supplier in every action", async () => {
    const [bill] = await b.db<{ id: string }>("select id from bills");
    const [item] = await b.db<{ id: string }>("select id from bill_items");
    const [payment] = await b.db<{ id: string }>("select id from payments");
    const tries = [
      () => sell(a.owner, { customerId: b.ramesh, lines: [a.hinges(1)] }),
      () => sell(a.owner, { customerId: a.ramesh, lines: [b.hinges(1)] }),
      () => a.owner("cancelBill", { id: bill.id, reason: "Not mine", money: "undo" }),
      () => a.owner("returnItems", { requestId: uuid(), billId: bill.id, items: [{ billItemId: item.id, qty: 1 }], restock: true, settle: "balance" }),
      () => a.owner("savePayments", { requestId: uuid(), direction: "in", lines: [{ customerId: b.ramesh, amount: 1, method: "cash", paidOn: today() }] }),
      () => a.owner("cancelPayment", { id: payment.id, reason: "Not mine" }),
      () => a.owner("correctStock", { stockItemId: b.hinge.items[0], counted: 0, reason: "Lost" }),
      () => a.owner("saveCustomer", { id: b.ramesh, name: "Stolen" }),
      () => a.owner("saveWorker", { id: b.workerId, name: "Stolen", maxDiscountBp: 0 }),
      () => a.owner("setProductActive", { id: b.hinge.id, active: false }),
      () => a.owner("saveProduct", { id: b.hinge.id, name: "Stolen", unit: "each", word: "piece", rate: 1, gstBp: 0, sizes: [{}] }),
    ];
    const [supplier] = await b.db<{ id: string }>("select id from suppliers"), [driver] = await b.db<{ id: string }>("select id from drivers"), [bought] = await b.db<{ id: string }>("select id from purchases"), [got] = await b.db<{ id: string }>("select id from purchase_items");
    tries.push(
      () => a.owner("saveSupplier", { id: supplier.id, name: "Stolen" }),
      () => a.owner("savePurchase", { requestId: uuid(), supplierId: supplier.id, receivedOn: today(), items: [{ stockItemId: a.hinge.items[0], qty: 1 }] }),
      () => a.owner("saveCosts", { purchaseId: bought.id, costs: [] }),
      () => a.owner("cancelPurchase", { id: bought.id, reason: "Not mine" }),
      () => a.owner("returnPurchase", { requestId: uuid(), purchaseId: bought.id, items: [{ itemId: got.id, qty: 1 }], settle: "balance" }),
      () => a.owner("saveDriver", { id: driver.id, name: "Stolen" }),
      () => a.owner("saveDelivery", { billId: bill.id, delivery: {} }),
      () => sell(a.owner, { customerId: a.ramesh, lines: [a.hinges(1)], delivery: { driverId: driver.id } }),
    );
    const { id: direct } = await b.owner("saveDirect", { requestId: uuid(), customerId: b.ramesh, supplierId: supplier.id, amount: 1, day: today() });
    await b.owner("cancelAdjustment", { id: direct, reason: "Only to try" });
    const { id: change } = await b.owner("changeBalance", { requestId: uuid(), customerId: b.haryana, amount: 1, day: today(), reason: "Freight" });
    const [mine] = [(await a.owner("saveSupplier", { name: "Ours" })).id];
    tries.push(
      () => a.owner("saveDirect", { requestId: uuid(), customerId: b.ramesh, supplierId: mine, amount: 1, day: today() }),
      () => a.owner("saveDirect", { requestId: uuid(), customerId: a.ramesh, supplierId: supplier.id, amount: 1, day: today() }),
      () => a.owner("changeBalance", { requestId: uuid(), customerId: b.ramesh, amount: 1, day: today(), reason: "Not mine" }),
      () => a.owner("changeBalance", { requestId: uuid(), supplierId: supplier.id, amount: 1, day: today(), reason: "Not mine" }),
      () => a.owner("cancelAdjustment", { id: change, reason: "Not mine" }),
    );
    for (const [i, t] of tries.entries()) await expect(t(), `try ${i}`).rejects.toThrow();
    expect(await b.owes(b.ramesh)).toBe(5300 - 100);
    expect(await b.stock(b.hinge.items[0])).toBe(99);
  });

  it("the database itself refuses a row that names another business", async () => {
    const row = (business_id: string, customer_id: string) => a.db("insert into customer_entries (business_id, customer_id, entry_date, kind, amount, user_id) values ($1, $2, now(), 'bill', 1, $3)", [business_id, customer_id, a.workerId]);
    await expect(row(b.businessId, b.ramesh)).rejects.toThrow(/row-level security|not found/);
    await expect(row(a.businessId, b.ramesh)).rejects.toThrow(/not found|foreign key/);
  });
});

describe("history cannot be rewritten by the app", () => {
  it.each([
    "delete from bills", "update bills set total = 0", "update bill_items set qty = 1", "delete from payments", "update payments set amount = 1",
    "update stock_movements set delta = 1", "delete from stock_movements", "update customer_entries set amount = 1", "delete from customer_entries",
    "update change_log set summary = ''", "delete from change_log", "update stock_items set qty = 5", "update customers set balance = 0",
    "update credit_notes set total = 0", "update supplier_entries set amount = 1", "delete from supplier_entries", "update suppliers set balance = 0", "update purchase_returns set total = 0", "delete from purchase_returns", "update bills set sale_type = 'retail'", "delete from counters", "update bills set freight = 0", "update bills set other_charge = 0", "update bills set balance_before = 0", "update bills set last_paid = 1", "update adjustments set amount = 1", "update adjustments set day = now()", "update adjustments set customer_id = null", "delete from adjustments", "select * from schema_migrations", "update users set role = 'owner'", "update businesses set active = false",
  ])("%s", async (sql) => {
    await expect(a.db(sql)).rejects.toThrow(/permission denied/);
  });
});

describe("signing in", () => {
  it("needs both the person and an allowed device, and ends when either is removed", async () => {
    const [d, d2] = await inBusiness(a.businessId, async (tx) => [await addDevice(tx, a.businessId, "Counter"), await addDevice(tx, a.businessId, "Other")]);
    const session = await inBusiness(a.businessId, (tx) => addSession(tx, a.businessId, a.workerId, d.id));
    expect((await findSession(session, d.token))?.user.name).toBe("Suresh");
    expect(await findSession(session, d2.token)).toBeNull();
    expect(await findSession(session, "wrong")).toBeNull();
    await a.owner("removeDevice", { id: d.id });
    expect(await findSession(session, d.token)).toBeNull();
    const s2 = await inBusiness(a.businessId, (tx) => addSession(tx, a.businessId, a.workerId, d2.id));
    await a.owner("saveWorker", { id: a.workerId, name: "Suresh", maxDiscountBp: 500, active: false });
    expect(await findSession(s2, d2.token)).toBeNull();
  });
  it("locks after five wrong PINs, and the count survives the error", async () => {
    const go = (pin: string) => inBusiness(b.businessId, (tx) => checkUserSecret(tx, b.workerId, pin, "pin"));
    await go("1234");
    for (let i = 0; i < 5; i++) await expect(go("0000")).rejects.toThrow(/Wrong PIN/);
    await expect(go("1234")).rejects.toThrow(/Too many/);
  });
  it("uses a device code once", async () => {
    const { sha256, cleanCode } = await import("@/server/secrets");
    const { code } = await b.owner("makeDeviceCode", { label: "New phone" });
    const use = () => inBusiness(null, (tx) => tx.maybe("select * from auth_use_device_code($1)", [sha256(cleanCode(code.toLowerCase()))]));
    expect((await use())?.business_id).toBe(b.businessId);
    expect(await use()).toBeNull();
  });
});
