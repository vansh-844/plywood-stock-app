/**
 * Puts the file made by convert.mjs into its shop, or takes it out again. Whole or not at all.
 *   npx tsx --conditions=react-server scripts/old-software/load.ts load|replace|undo file.json.gz [dry]
 * load keeps the shop's own records, and on top of an earlier load it replaces that one. replace first removes ALL items, parties, bills,
 * purchases, payments and stock of this shop. Logins, devices, shop details and the list of changes stay. dry does it all and saves nothing.
 */
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import pg from "pg";
import { pgConfig } from "@/lib/pg-config";
import { checkBooks } from "@/server/books";
import { Tx } from "@/server/db";

type Row = Record<string, unknown>;
type Count = { count: number; total: number };
type File = {
  shop: string; user: string; tables: Record<string, Row[]>;
  expect: {
    owed: { customer: string | null; supplier: string | null; amount: number }[]; stock: { item: string; qty: number }[];
    bills: Count; doors: Count; purchases: Count; saleReturns: Count; purchaseReturns: Count; received: Count; paid: Count;
  };
};
/** Things that stay when a load is repeated, because the app's own records may use them */
const LISTS = ["products", "stock_items", "customers", "suppliers"];
/** In the order they are filled */
const HISTORY = ["bills", "bill_items", "credit_notes", "credit_note_items", "purchases", "purchase_items", "purchase_returns", "purchase_return_items", "payments", "stock_movements", "customer_entries", "supplier_entries"];
/** Made by this import: ids of version 5, or the import's own user */
const OURS = "substr(id::text, 15, 1) = '5'";

async function main() {
  const [what, path, last] = process.argv.slice(2);
  if (!["load", "replace", "undo"].includes(what) || (last && last !== "dry") || !path || !process.env.DATABASE_ADMIN_URL) throw new Error("Use load, replace or undo, with the file, and dry to only try. DATABASE_ADMIN_URL must be set");
  const file = JSON.parse(gunzipSync(fs.readFileSync(path)).toString()) as File, { shop, user } = file, t0 = Date.now(), dry = last === "dry";
  const say = (...x: unknown[]) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`, ...x);
  const db = new pg.Client(pgConfig(process.env.DATABASE_ADMIN_URL));
  await db.connect();
  const tx = new Tx(db as never), n = async (sql: string, p: unknown[] = [shop]) => Number((await tx.one<{ n: number }>(sql, p)).n);
  try {
    await db.query("begin");
    await db.query("set local statement_timeout = 0");
    const b = await tx.maybe<{ name: string; default_credit_limit: number; default_payment_days: number }>("select name, default_credit_limit, default_payment_days from businesses where id = $1 for no key update", [shop]);
    if (!b) throw new Error("This shop is not in the database");
    const own = async () => {
      const out: Record<string, number> = {};
      for (const t of ["bills", "bill_items", "payments", "customers", "suppliers", "products"]) out[t] = await n(`select count(*) as n from ${t} where business_id = $1 and not ${OURS}`);
      return { ...out, ...(await tx.one("select coalesce(sum(balance), 0)::bigint as owed from customers where business_id = $1 and substr(id::text, 15, 1) <> '5'", [shop])) };
    };
    if (what === "replace") {
      const gone = await wipe(tx, shop);
      say(`${b.name}. Removed:`, gone);
      await note(tx, shop, `Removed the shop's earlier records to start from the old software's data: ${Object.entries(gone).map(([t, c]) => `${c} ${t.replace(/_/g, " ")}`).join(", ") || "none"}`);
    }
    const before = await own();
    say(`${b.name}. The shop's own records, kept:`, before);

    const again = !!(await tx.maybe("select 1 as x from users where id = $1", [user]));
    if (again) await clear(tx, shop, user);
    if (again) say("took out the earlier import");
    if (what === "undo") {
      if (!again) throw new Error("There is no import to take out");
      for (const t of [...LISTS].reverse()) await db.query(`delete from ${t} where business_id = $1 and ${OURS}`, [shop]);
      await db.query("delete from users where id = $1", [user]);
      await note(tx, shop, "Took out the data from the old software");
    } else {
      for (const t of ["products", "customers", "suppliers"]) {
        const same = await n(`select count(*) as n from ${t} where business_id = $1 and not ${OURS} and lower(btrim(name)) = any($2)`, [shop, file.tables[t].map((r) => String(r.name).toLowerCase())]);
        if (same) throw new Error(`${same} of the shop's own ${t} have the same name as one in the file. Rename them first, so nothing is there twice`);
      }
      // Never signs in: no PIN, not active
      await db.query("insert into users (id, business_id, name, role, active) values ($1, $2, 'Old software', 'worker', false) on conflict (id) do nothing", [user, shop]);
      for (const r of file.tables.customers) {
        r.credit_limit ??= b.default_credit_limit;
        r.payment_days ??= b.default_payment_days;
      }
      for (const t of LISTS) await fill(db, t, shop, file.tables[t], "on conflict (id) do nothing");
      for (const t of HISTORY) await fill(db, t, shop, file.tables[t]);
      say("rows are in");
      await compare(tx, file);
      await note(tx, shop, `Brought in the data from the old software: ${file.expect.bills.count} bills, ${file.expect.purchases.count} purchases, ${file.tables.payments.length} payments, ${file.tables.products.length} items, ${file.tables.customers.length + file.tables.suppliers.length} parties`);
    }
    const wrong = await checkBooks(tx);
    if (wrong.length) throw new Error(`The books do not match: ${wrong.slice(0, 10).join("; ")} (${wrong.length})`);
    const after = await own();
    if (JSON.stringify(after) !== JSON.stringify(before)) throw new Error("The shop's own records changed");
    say("the books match, and the shop's own records are as they were");
    await db.query(dry ? "rollback" : "commit");
    say(dry ? "TRIED, nothing was saved" : "SAVED");
    if (!dry) await db.query("analyze");
  } catch (e) {
    await db.query("rollback").catch(() => {});
    throw e;
  } finally {
    await db.end();
  }
}

/** Column names come from convert.mjs, never from the old data */
async function fill(db: pg.Client, table: string, shop: string, rows: Row[], more = "") {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  if (cols.some((c) => !/^[a-z_]+$/.test(c))) throw new Error("bad column");
  for (let i = 0; i < rows.length; i += 1000)
    await db.query(`insert into ${table} (business_id, ${cols.join(", ")}) select $1, ${cols.map((c) => `r.${c}`).join(", ")} from rows from (jsonb_populate_recordset(null::${table}, $2::jsonb)) with ordinality as r order by r.ordinality ${more}`, [shop, JSON.stringify(rows.slice(i, i + 1000))]);
}

/** Every record of the shop's trade, and the numbers, so the next bill is 1 again. Only this shop */
async function wipe(tx: Tx, shop: string) {
  const gone: Record<string, number> = {};
  for (const t of ["approvals", "held_bills", ...[...HISTORY].reverse(), "vehicles", "drivers", "day_closings", "counters", ...[...LISTS].reverse()]) {
    const { n } = await tx.one<{ n: number }>(`with d as (delete from ${t} where business_id = $1 returning 1) select count(*) as n from d`, [shop]);
    if (Number(n)) gone[t] = Number(n);
  }
  return gone;
}

/** Takes the imported history out and works the kept totals out again from what is left */
async function clear(tx: Tx, shop: string, user: string) {
  // The app's own records can point at an old bill, such as a return today of goods sold then
  const uses = await tx.many<{ what: string; n: number }>(
    `select * from (
       select 'returns' as what, count(*) as n from credit_notes where business_id = $1 and created_by <> $2 and substr(bill_id::text, 15, 1) = '5'
       union all select 'purchase returns', count(*) from purchase_returns where business_id = $1 and created_by <> $2 and substr(purchase_id::text, 15, 1) = '5'
       union all select 'payments', count(*) from payments where business_id = $1 and created_by <> $2 and substr(bill_id::text, 15, 1) = '5'
       union all select 'copied bills', count(*) from bills where business_id = $1 and created_by <> $2 and substr(copied_from::text, 15, 1) = '5'
       union all select 'cancelled old records', (select count(*) from bills where business_id = $1 and created_by = $2 and status <> 'ok') + (select count(*) from payments where business_id = $1 and created_by = $2 and status <> 'ok') + (select count(*) from purchases where business_id = $1 and created_by = $2 and status <> 'ok')
     ) x where n > 0`, [shop, user]);
  if (uses.length) throw new Error(`The app's own records use the old ones: ${uses.map((u) => `${u.n} ${u.what}`).join(", ")}. Nothing was changed`);
  for (const t of [...HISTORY].reverse()) {
    const by = /entries|movements/.test(t) ? "user_id = $2" : /_items$/.test(t) ? `${OURS} and $2::uuid is not null` : "created_by = $2";
    await tx.many(`delete from ${t} where business_id = $1 and ${by}`, [shop, user]);
  }
  for (const [t, h, key, col, kept] of [["stock_items", "stock_movements", "stock_item_id", "delta", "qty"], ["customers", "customer_entries", "customer_id", "amount", "balance"], ["suppliers", "supplier_entries", "supplier_id", "amount", "balance"]])
    await tx.many(`update ${t} x set ${kept} = coalesce((select sum(${col}) from ${h} where ${key} = x.id), 0) where business_id = $1`, [shop]);
}

/** Every party's balance, every item's stock, and the number and total of each kind, against the old tables */
async function compare(tx: Tx, { shop, user, expect }: File) {
  const wrong: string[] = [];
  const owed = new Map((await tx.many(`select customer_id as id, sum(amount)::bigint as n from customer_entries where business_id = $1 and user_id = $2 group by 1
    union all select supplier_id, -sum(amount)::bigint from supplier_entries where business_id = $1 and user_id = $2 group by 1`, [shop, user])).map((r) => [r.id, Number(r.n)]));
  const bad = expect.owed.filter((p) => (owed.get(p.customer) ?? 0) + (owed.get(p.supplier) ?? 0) !== p.amount);
  if (bad.length) wrong.push(`${bad.length} parties' balances`);
  const stock = new Map((await tx.many("select stock_item_id as id, sum(delta) as n from stock_movements where business_id = $1 and user_id = $2 group by 1", [shop, user])).map((r) => [r.id, Number(r.n)]));
  // Counts are kept to 3 decimals, so a sum of several can be off by a thousandth or two
  const off = expect.stock.filter((s) => Math.abs((stock.get(s.item) ?? 0) - s.qty) > 0.0021);
  if (off.length) wrong.push(`the stock of ${off.length} items, by up to ${Math.max(...off.map((s) => Math.abs((stock.get(s.item) ?? 0) - s.qty)))}`);
  const kinds: [string, Count, string][] = [
    ["bills", expect.bills, "from bills where number ~ '^OLD/[0-9]+$' and"], ["door bills", expect.doors, "from bills where number like 'OLD/DOORS/%' and"], ["purchases", expect.purchases, "from purchases where number ~ '^P/OLD/[0-9]+$' and"],
    ["sale returns", expect.saleReturns, "from credit_notes where"], ["purchase returns", expect.purchaseReturns, "from purchase_returns where"],
    ["money received", expect.received, "from payments where direction = 'in' and"], ["money paid", expect.paid, "from payments where direction = 'out' and"],
  ];
  for (const [name, want, sql] of kinds) {
    // One old return can be against more than one bill. Those have -2, -3 at the end of the number
    const got = await tx.one<Count>(`select count(distinct regexp_replace(number, '-[0-9]+$', '')) as count, coalesce(sum(${/payments/.test(sql) ? "amount" : "total"}), 0)::bigint as total ${sql} business_id = $1 and created_by = $2`, [shop, user]);
    if (Number(got.count) !== want.count || Number(got.total) !== want.total) wrong.push(`${name} (${got.count} for ${got.total}, not ${want.count} for ${want.total})`);
    else console.log(`  ${name}: ${want.count}, Rs ${(want.total / 100).toFixed(2)}`);
  }
  if (wrong.length) throw new Error(`Not the same as the old software: ${wrong.join("; ")}`);
  console.log(`  balances of ${expect.owed.length} parties and stock of ${expect.stock.length} items are the same as in the old software`);
}
const note = (tx: Tx, shop: string, summary: string) => tx.insert("change_log", { business_id: shop, user_name: "Old software", action: "import", summary });

main().catch((e) => {
  // A database error's detail can hold a row of real data, so only its message is shown
  console.error(e.message);
  process.exitCode = 1;
});
