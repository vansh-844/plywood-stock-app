import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { addDays, fyOf, today } from "@/lib/dates";
import { closePool, inBusiness } from "@/server/db";
import * as q from "@/server/queries";
import { migrate } from "../../scripts/migrate";
import { asAdmin, booksAreRight, closeAdmin, oldBill, openShop, reader, sell, uuid, type Shop } from "./shop";

/** A database of its own, stopped at 0004 and used for a while, the way the running shop's is. */
const NEW = "0005_charges_adjustments.sql", dir = path.resolve("db/migrations"), name = `shop_old_${process.pid}`;
let root: pg.Client, admin: string, app: string, s: Shop, first: { id: string; total: number };
const old = { day: addDays(today(), -40), rate: 4500 };
const tables = async () => (await asAdmin((tx) => tx.many<{ t: string }>("select table_name as t from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' and table_name <> 'schema_migrations' order by 1"))).map((r) => r.t);
/** Every row of every table, with only the columns there were before. */
async function rows(cols: Record<string, string[]>) {
  const out: Record<string, unknown[]> = {};
  for (const [t, c] of Object.entries(cols)) out[t] = (await asAdmin((tx) => tx.many<{ r: string }>(`select row(${c.join(", ")})::text as r from ${t} order by 1`))).map((x) => x.r);
  return out;
}
let columns: Record<string, string[]>, before: Record<string, unknown[]>;

beforeAll(async () => {
  root = new pg.Client({ connectionString: process.env.DATABASE_ADMIN_URL });
  await root.connect();
  await root.query(`create database ${name}`);
  const on = (url: string) => { const u = new URL(url); u.pathname = `/${name}`; return u.href; };
  [admin, app] = [on(process.env.DATABASE_ADMIN_URL!), on(process.env.DATABASE_URL!)];
  const db = new pg.Client({ connectionString: admin });
  await db.connect();
  await db.query("create table schema_migrations (name text primary key, at timestamptz not null default now())");
  await db.query("alter table schema_migrations enable row level security");
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql") && x < NEW).sort()) {
    await db.query(fs.readFileSync(path.join(dir, f), "utf8"));
    await db.query("insert into schema_migrations (name) values ($1)", [f]);
  }
  await db.end();
  // Only this file: each test file has its own process and pool
  [process.env.DATABASE_ADMIN_URL, process.env.DATABASE_URL] = [admin, app];

  // Adding a worker writes them on the staff list too, which is not there yet. Something to write on until the move
  await asAdmin((tx) => tx.many("create table staff (id uuid default gen_random_uuid(), business_id uuid, name text, user_id uuid)"));
  await asAdmin((tx) => tx.many("grant all on staff to shop_app"));
  s = await openShop();
  await asAdmin((tx) => tx.many("drop table staff"));
  const fy = fyOf(old.day);
  first = await asAdmin((tx) => oldBill(tx, s, { customerId: s.ramesh, number: `${fy}/1`, fy, seq: 1, day: old.day, qty: 10, rate: old.rate, paid: 10000, account: true }));
  await asAdmin((tx) => tx.many("insert into counters (business_id, kind, fy, next) values ($1, 'bill', $2, 2)", [s.businessId, fy]));
  const { id: supplierId } = await s.owner("saveSupplier", { name: "Before", opening: 70000 });
  await s.owner("savePurchase", { requestId: uuid(), supplierId, receivedOn: today(), items: [{ stockItemId: s.hinge.items[0], qty: 5, cost: 3000 }] });
  await s.owner("savePayments", { requestId: uuid(), direction: "in", lines: [{ customerId: s.ramesh, amount: 3000, method: "upi", paidOn: addDays(today(), -3) }] });
  await s.owner("savePayments", { requestId: uuid(), direction: "out", lines: [{ supplierId, amount: 2000, method: "bank", paidOn: today() }] });
  const found = await asAdmin((tx) => tx.many<{ t: string; c: string }>("select table_name as t, column_name as c from information_schema.columns where table_schema = 'public' order by 1, ordinal_position"));
  const own = await tables();
  columns = Object.fromEntries(own.map((t) => [t, found.filter((x) => x.t === t).map((x) => x.c)]));
  before = await rows(columns);
  await migrate(admin, app, () => {});
}, 30_000);
afterAll(async () => {
  await closePool();
  await closeAdmin();
  await root.query(`drop database if exists ${name} with (force)`);
  await root.end();
});

it("adds to a database in use without changing a row of it", async () => {
  expect(before.bills).toHaveLength(1);
  expect(before.customer_entries).toHaveLength(3);
  expect(await rows(columns)).toEqual(before);
  expect(await tables()).toEqual([...Object.keys(columns), "adjustments", "cash_entries", "day_checks", "staff"].sort());
  expect(await s.db("select freight, other_charge, other_charge_for, balance_before, last_paid, last_paid_on from bills")).toEqual([{ freight: 0, other_charge: 0, other_charge_for: "", balance_before: null, last_paid: null, last_paid_on: null }]);
  expect(await s.db("select name, user_id, active from staff")).toEqual([{ name: "Suresh", user_id: s.workerId, active: true }]);
  const said: string[] = [];
  await migrate(admin, app, (x) => said.push(x)); // again: nothing left to do
  expect(said).toEqual([]);
  expect(await booksAreRight()).toEqual([]);
});

it("the app that was running can still save its kind of bill", async () => {
  const fy = fyOf(today()), { seq } = await asAdmin((tx) => tx.one("insert into counters (business_id, kind, fy, next) values ($1, 'bill', $2, 2) on conflict (business_id, kind, fy) do update set next = counters.next + 1 returning next - 1 as seq", [s.businessId, fy]));
  const b = await inBusiness(s.businessId, (tx) => oldBill(tx, s, { customerId: s.ramesh, number: `${fy}/${seq}`, fy, seq, day: today(), qty: 2, rate: 4500, paid: 600, account: true })); // as shop_app
  expect((await reader(s)((c) => q.bill(c, b.id)))!).toMatchObject({ total: 10600, credit: 10000, freight: 0, balanceBefore: null });
  expect(await s.owes(s.ramesh)).toBe(53100 - 10000 - 3000 + 10000);
  expect(await booksAreRight()).toEqual([]);
});

it("the database checks the new parts of a bill", async () => {
  const set = (sql: string) => asAdmin((tx) => tx.many(`update bills set ${sql} where id = $1`, [first.id]));
  await expect(set("freight = 100")).rejects.toThrow(/bills_total_parts_check/);
  await expect(set("total = total + 100, credit = credit + 100")).rejects.toThrow(/bills_total_parts_check/);
  await expect(set("freight = -100, total = total - 100, credit = credit - 100")).rejects.toThrow(/freight/);
  await expect(set("last_paid = 5")).rejects.toThrow(/last_paid_both/);
  await expect(set("last_paid = 0, last_paid_on = now()")).rejects.toThrow(/last_paid/);
  const add = (row: object) => s.db("insert into adjustments (business_id, request_id, created_by, day, kind, customer_id, supplier_id, amount) select $1, gen_random_uuid(), $2, now(), x.kind, x.c, x.s, x.amount from jsonb_to_record($3) as x(kind text, c uuid, s uuid, amount bigint)", [s.businessId, s.workerId, JSON.stringify(row)]);
  const [{ id: sup }] = await s.db<{ id: string }>("select id from suppliers");
  for (const bad of [{ kind: "direct", c: s.ramesh, amount: 1 }, { kind: "direct", c: s.ramesh, s: sup, amount: -1 }, { kind: "change", c: s.ramesh, s: sup, amount: 1 }, { kind: "change", amount: 1 }, { kind: "change", c: s.ramesh, amount: 0 }])
    await expect(add(bad), JSON.stringify(bad)).rejects.toThrow(/violates check constraint/);
});

it("the database checks entries, and lets the app change no amount of them", async () => {
  const entry = (row: object) => s.db("insert into cash_entries (business_id, request_id, created_by, day, kind, what, staff_id, direction, amount, cut, method) select $1, gen_random_uuid(), $2, now(), x.kind, coalesce(x.what, ''), x.staff, coalesce(x.dir, 'out'), x.amount, coalesce(x.cut, 0), coalesce(x.method, 'cash') from jsonb_to_record($3) as x(kind text, what text, staff uuid, dir text, amount bigint, cut bigint, method text)", [s.businessId, s.workerId, JSON.stringify(row)]);
  const [{ id: staff }] = await s.db<{ id: string }>("select id from staff");
  for (const bad of [{ kind: "expense", amount: 1 }, { kind: "expense", what: "Tea", amount: -1 }, { kind: "expense", what: "Tea", amount: 0 }, { kind: "expense", what: "Tea", amount: 1, dir: "in" }, { kind: "salary", amount: 1 }, { kind: "family", what: "Amit", staff, amount: 1 }, { kind: "advance", staff, amount: 1, cut: 1 }, { kind: "home", amount: 1, method: "upi" }])
    await expect(entry(bad), JSON.stringify(bad)).rejects.toThrow(/violates check constraint/);
  await entry({ kind: "expense", what: "Tea", amount: 100 });
  await expect(s.db("update cash_entries set amount = 1")).rejects.toThrow(/permission denied/);
  for (const t of ["cash_entries", "day_checks", "staff"]) await expect(s.db(`delete from ${t}`), t).rejects.toThrow(/permission denied/);
});

it("the new app goes on from there: returns, last price, balance on the next bill", async () => {
  expect((await reader(s)((c) => q.lastPrices(c, s.ramesh)))[s.hinge.id].rate).toBe(old.rate);
  const [i] = await s.db<{ id: string }>("select id from bill_items where bill_id = $1", [first.id]);
  expect((await s.owner("returnItems", { requestId: uuid(), billId: first.id, restock: true, settle: "balance", items: [{ billItemId: i.id, qty: 10 }] })).total).toBe(first.total);
  const owes = await s.owes(s.ramesh), b = await sell(s.owner, { customerId: s.ramesh, lines: [s.hinges(1)], freight: 4700 });
  expect(b.total).toBe(10000);
  expect(await s.db("select balance_before, last_paid, last_paid_on from bills where id = $1", [b.id])).toEqual([{ balance_before: owes, last_paid: 600, last_paid_on: today() }]);
  expect(await booksAreRight()).toEqual([]);
});
