import "server-only";
import { addDays } from "@/lib/dates";
import type { Method } from "@/lib/labels";
import { before, billingFor, groups, keyOf, type Group, type Range, type Step } from "@/lib/report";
import { isOwner, type Ctx } from "./context";
import { dues, type SaleType } from "./queries";

/**
 * The owner's reports. They read the bills themselves, so they are always right now, and nothing has to run at night.
 * See docs/RULES.md for what counts as a sale, and docs/ARCHITECTURE.md for how long they take and what to do if that grows.
 *
 * Amounts are goods before GST, after returns, so the items of a report always add up to its total.
 */
export type Ask = Range & { type: SaleType | null; items: string[] };

function ownerOnly(ctx: Ctx) {
  if (!isOwner(ctx)) throw new Error("reports are for the owner only");
}
const units = (qty: string) => `(case i.unit when 'sqft' then ${qty} * i.length * i.width / case i.dim_unit when 'in' then 144 else 1 end else ${qty} end)`;
const line = (sign: "" | "-", qty: string, amount: string) =>
  `i.product_id, i.unit, i.word, ${sign}${qty} as qty, case i.unit when 'sqft' then ${sign}${units(qty)} else 0 end as area, ${sign}${amount} as amount,
   ${sign}round(${units(qty)} * nullif(i.cost, 0)) as cost, case when i.cost > 0 then ${sign}${amount} else 0 end as known`;
/** Each line sold in the range, and each line that came back as a minus on the day it did. $1 from, $2 to, $3 retail or wholesale. A cost of 0 is one nobody typed. */
const lines = (where = "true") => `(
  select b.bill_date as day, ${line("", "i.qty", "i.taxable")} from bills b join bill_items i on i.bill_id = b.id
   where b.status = 'ok' and not b.opening_dues and b.bill_date between $1 and $2 and ($3::text is null or b.sale_type = $3) and ${where}
  union all
  select n.note_date, ${line("-", "r.qty", "r.taxable")} from credit_notes n join bills b on b.id = n.bill_id join credit_note_items r on r.credit_note_id = n.id join bill_items i on i.id = r.bill_item_id
   where not b.opening_dues and n.note_date between $1 and $2 and ($3::text is null or b.sale_type = $3) and ${where}) x`;
const args = (f: Pick<Ask, "from" | "to" | "type">) => [f.from, f.to, f.type];

/** The first day with a real bill. */
const firstDay = async (ctx: Ctx, type: SaleType | null) => (await ctx.tx.one<{ d: string | null }>("select min(bill_date) as d from bills where status = 'ok' and not opening_dues and ($1::text is null or sale_type = $1)", [type])).d;
/** The period before, if the shop was already making bills for all of it. Part of a period would make every change look large. */
async function earlier(ctx: Ctx, f: Ask): Promise<Range | null> {
  const first = await firstDay(ctx, f.type), was = before(f);
  return first && first <= was.from ? was : null;
}

/** Quantities by unit. "sqft" is an area, the others are the word an item is counted by. They are never added together. */
export type Quantities = Record<string, number>;
export type Bar = Group & { amount: number; qty: Quantities; profit: number };
export type Trend = {
  bars: Bar[]; amount: number; qty: Quantities; /** units, the one that sells for the most first */ units: string[];
  profit: number; /** The sales the profit was worked out on */ known: number;
  was: { amount: number; qty: Quantities } | null; first: string | null;
};
type DayRow = { day: string; unit: string; word: string; qty: number; area: number; amount: number; cost: number; known: number };
const byDay = (ctx: Ctx, f: Ask) => ctx.tx.many<DayRow>(
  `select day, unit, word, sum(qty) as qty, round(sum(area), 3) as area, sum(amount)::bigint as amount, coalesce(sum(cost), 0)::bigint as cost, sum(known)::bigint as known
     from ${lines(f.items.length ? "i.product_id = any($4::uuid[])" : "true")} group by 1, 2, 3`, [...args(f), ...(f.items.length ? [f.items] : [])]);

const add = (q: Quantities, unit: string, n: number) => { q[unit] = Math.round(((q[unit] ?? 0) + n) * 1000) / 1000; };
const count = (q: Quantities, r: DayRow) => { add(q, r.word, r.qty); if (r.unit === "sqft") add(q, "sqft", r.area); };

/** Sales amount, quantity and profit over time. */
export async function trend(ctx: Ctx, f: Ask, by: Step): Promise<Trend> {
  ownerOnly(ctx);
  const rows = await byDay(ctx, f), was = await earlier(ctx, f);
  const bars: Bar[] = groups(f, by).map((g) => ({ ...g, amount: 0, qty: {}, profit: 0 })), at = new Map(bars.map((b) => [b.key, b]));
  const out: Trend = { bars, amount: 0, qty: {}, units: [], profit: 0, known: 0, was: null, first: await firstDay(ctx, f.type) }, worth = new Map<string, number>();
  for (const r of rows) {
    const bar = at.get(keyOf(r.day, by))!, profit = r.known - r.cost, unit = r.unit === "sqft" ? "sqft" : r.word;
    for (const x of [bar, out]) (x.amount += r.amount, x.profit += profit, count(x.qty, r));
    out.known += r.known;
    worth.set(unit, (worth.get(unit) ?? 0) + r.amount);
  }
  out.units = Object.keys(out.qty).sort((a, b) => (worth.get(b) ?? 0) - (worth.get(a) ?? 0) || a.localeCompare(b));
  if (was) {
    out.was = { amount: 0, qty: {} };
    for (const r of await byDay(ctx, { ...f, ...was })) (out.was.amount += r.amount, count(out.was.qty, r));
  }
  return out;
}

export type Figures = { bills: number; /** All of the bills with GST, freight and rounding, after returns */ total: number; credit: number; received: number; owed: number };
export async function figures(ctx: Ctx, f: Ask): Promise<Figures> {
  ownerOnly(ctx);
  return ctx.tx.one<Figures>(
    `select b.n as bills, (b.total - coalesce(n.total, 0))::bigint as total, b.credit,
       (select coalesce(sum(amount), 0)::bigint from payments where status = 'ok' and direction = 'in' and paid_on between $1 and $2) as received,
       (select coalesce(sum(balance), 0)::bigint from customers where balance > 0) as owed
       from (select count(*) as n, coalesce(sum(total), 0)::bigint as total, coalesce(sum(credit), 0)::bigint as credit from bills where status = 'ok' and not opening_dues and bill_date between $1 and $2 and ($3::text is null or sale_type = $3)) b,
            (select sum(n.total) as total from credit_notes n join bills b on b.id = n.bill_id where not b.opening_dues and n.note_date between $1 and $2 and ($3::text is null or b.sale_type = $3)) n`, args(f));
}
/** Bills that only brought old dues in, inside the range. They are left out, and the page says so. */
export async function leftOut(ctx: Ctx, f: Range) {
  ownerOnly(ctx);
  return ctx.tx.one<{ n: number; total: number }>("select count(*) as n, coalesce(sum(total), 0)::bigint as total from bills where status = 'ok' and opening_dues and bill_date between $1 and $2", [f.from, f.to]);
}
export async function itemNames(ctx: Ctx, ids: string[]) {
  return ids.length ? ctx.tx.many<{ id: string; name: string }>("select id, name from products where id = any($1::uuid[]) order by name", [ids]) : [];
}

const TOP = 20;
export type ItemRow = { id: string; name: string; unit: string; word: string; qty: number; area: number; amount: number; profit: number | null; known: number; was: number | null };
/** Best items by amount, by profit, or by the quantity in one unit. `was` is the same figure in the period before. */
export async function topItems(ctx: Ctx, f: Ask, sort: string): Promise<{ rows: ItemRow[]; compared: boolean }> {
  ownerOnly(ctx);
  const figure = sort === "amount" ? "sum(amount)" : sort === "profit" ? "sum(known) - sum(cost)" : sort === "sqft" ? "sum(area)" : "sum(qty) filter (where word = $4)";
  const word = ["amount", "profit", "sqft"].includes(sort) ? [] : [sort], n = 4 + word.length;
  const rows = await ctx.tx.many<Omit<ItemRow, "was">>(
    `select t.*, p.name, p.unit, p.word from (
       select product_id as id, sum(qty) as qty, round(sum(area), 3) as area, sum(amount)::bigint as amount, (sum(known) - sum(cost))::bigint as profit, sum(known)::bigint as known, ${figure} as figure
         from ${lines()} group by 1 having ${figure} > 0 order by figure desc, id limit $${n}) t join products p on p.id = t.id order by t.figure desc, t.id`, [...args(f), ...word, TOP]);
  const was = await earlier(ctx, f);
  const old = was && rows.length ? new Map((await ctx.tx.many<{ id: string; n: number | null }>(
    `select product_id as id, ${figure} as n from ${lines(`i.product_id = any($${n}::uuid[])`)} group by 1`, [was.from, was.to, f.type, ...word, rows.map((r) => r.id)])).map((r) => [r.id, r.n ?? 0])) : null;
  return { rows: rows.map(({ id, name, unit, word, qty, area, amount, profit, known }) => ({ id, name, unit, word, qty, area, amount, profit, known, was: old && (old.get(id) ?? 0) })), compared: !!was };
}

export type PartyRow = { id: string | null; name: string; amount: number; bills: number; was: number | null };
const PARTIES = `(
  select customer_id, taxable as amount, 1 as bills from bills b where status = 'ok' and not opening_dues and bill_date between $1 and $2 and ($3::text is null or sale_type = $3)
  union all
  select b.customer_id, -n.taxable, 0 from credit_notes n join bills b on b.id = n.bill_id where not b.opening_dues and n.note_date between $1 and $2 and ($3::text is null or b.sale_type = $3)) x`;
/** Who bought the most. Everyone without an account is one line. `less` lists those whose buying went down the most instead. */
export async function topParties(ctx: Ctx, f: Ask, less: boolean): Promise<{ rows: PartyRow[]; compared: boolean }> {
  ownerOnly(ctx);
  const was = await earlier(ctx, f);
  if (less && !was) return { rows: [], compared: false };
  const all = (r: Range) => ctx.tx.many<{ id: string | null; amount: number; bills: number }>(`select customer_id as id, sum(amount)::bigint as amount, sum(bills) as bills from ${PARTIES} group by 1`, [r.from, r.to, f.type]);
  const now = await all(f), old = was && new Map((await all(was)).map((r) => [r.id, r.amount]));
  const seen = new Set(now.map((r) => r.id)), rows = [...now, ...[...(old?.keys() ?? [])].filter((id) => !seen.has(id)).map((id) => ({ id, amount: 0, bills: 0 }))].map((r) => ({ ...r, was: old && (old.get(r.id) ?? 0) }));
  const top = (less ? rows.filter((r) => r.id && r.was! > r.amount).sort((a, b) => b.was! - b.amount - (a.was! - a.amount)) : rows.filter((r) => r.amount > 0).sort((a, b) => b.amount - a.amount)).slice(0, TOP);
  const names = new Map((await ctx.tx.many<{ id: string; name: string }>("select id, name from customers where id = any($1::uuid[])", [top.flatMap((r) => r.id ?? [])])).map((c) => [c.id, c.name]));
  return { rows: top.map((r) => ({ ...r, name: r.id ? names.get(r.id)! : "Walk-in" })), compared: !!was };
}

export type MoneyBar = Group & { in: number; out: number };
export type Money = { bars: MoneyBar[]; in: number; out: number; credit: number; methods: { method: Method; in: number; out: number }[] };
/** Money received and paid out. A cancelled payment never counts, on any day. */
export async function money(ctx: Ctx, f: Range, by: Step): Promise<Money> {
  ownerOnly(ctx);
  const rows = await ctx.tx.many<{ day: string; direction: "in" | "out"; method: Method; amount: number }>("select paid_on as day, direction, method, sum(amount)::bigint as amount from payments where status = 'ok' and paid_on between $1 and $2 group by 1, 2, 3", [f.from, f.to]);
  const bars: MoneyBar[] = groups(f, by).map((g) => ({ ...g, in: 0, out: 0 })), at = new Map(bars.map((b) => [b.key, b]));
  const methods = (["cash", "upi", "bank", "cheque"] as const).map((method) => ({ method: method as Method, in: 0, out: 0 }));
  const { credit } = await ctx.tx.one<{ credit: number }>("select coalesce(sum(credit), 0)::bigint as credit from bills where status = 'ok' and not opening_dues and bill_date between $1 and $2", [f.from, f.to]);
  const out: Money = { bars, in: 0, out: 0, credit, methods };
  for (const r of rows) for (const x of [at.get(keyOf(r.day, by))!, out, methods.find((m) => m.method === r.method)!]) x[r.direction] += r.amount;
  return out;
}

export type OweGroup = { key: "b30" | "b60" | "b90" | "older"; amount: number; parties: number; rows: { id: string; name: string; amount: number }[] };
/** What parties owe today, by how old it is. */
export async function owes(ctx: Ctx): Promise<{ total: number; groups: OweGroup[] }> {
  ownerOnly(ctx);
  const all = await dues(ctx);
  const out = (["b30", "b60", "b90", "older"] as const).map((key) => {
    const rows = all.filter((d) => d.aged[key] > 0).map((d) => ({ id: d.id, name: d.name, amount: d.aged[key] })).sort((a, b) => b.amount - a.amount);
    return { key, amount: rows.reduce((a, r) => a + r.amount, 0), parties: rows.length, rows: rows.slice(0, 10) };
  });
  return { total: out.reduce((a, g) => a + g.amount, 0), groups: out };
}

/** How long the shop must have been making bills before these can be told */
export const NEEDS = { out: 30, unsold: 90 };
const SOON = 14;
type Goods = { id: string; productId: string; name: string; length: number | null; width: number | null; dimUnit: string | null; word: string; qty: number };
export type StockReport = { billing: number; out: (Goods & { days: number })[] | null; unsold: (Goods & { last: string | null; worth: number | null })[] | null };
/** Items that will be finished soon at the speed they sell, and items nobody buys. Null: too early to say. */
export async function stockToActOn(ctx: Ctx): Promise<StockReport> {
  ownerOnly(ctx);
  const days = (await ctx.tx.many<{ d: string }>("select distinct bill_date as d from bills where status = 'ok' and not opening_dues and bill_date between $1 and $2 order by 1 desc", [addDays(ctx.today, -120), ctx.today])).map((r) => r.d);
  const billing = billingFor(days, ctx.today), goods = `s.id, p.id as "productId", p.name, s.length, s.width, p.dim_unit as "dimUnit", p.word, s.qty`;
  const over = Math.min(60, billing);
  const out = billing < NEEDS.out ? null : await ctx.tx.many<Goods & { days: number }>(
    `select ${goods}, floor(greatest(s.qty, 0) * $2::int / x.sold)::int as days
       from (select i.stock_item_id, sum(i.stock_qty) as sold, count(distinct b.id) as bills from bills b join bill_items i on i.bill_id = b.id where b.status = 'ok' and b.bill_date > $1 group by 1) x
       join stock_items s on s.id = x.stock_item_id and s.active join products p on p.id = s.product_id and p.active
      where x.sold > 0 and x.bills > 1 and greatest(s.qty, 0) * $2::int / x.sold < $3 order by days, x.bills desc, p.name limit $4`, [addDays(ctx.today, -over), over, SOON, TOP]);
  // Not what came in or was added in that time: it has had no chance yet
  const unsold = billing < NEEDS.unsold ? null : await ctx.tx.many<Goods & { last: string | null; worth: number | null }>(
    `select x.*, (select max(b.bill_date) from bill_items i join bills b on b.id = i.bill_id where i.product_id = x."productId" and i.stock_item_id = x.id and b.status = 'ok') as last from (
       select ${goods}, round(s.qty * nullif(p.last_cost, 0) * case p.unit when 'sqft' then s.length * s.width / case p.dim_unit when 'in' then 144 else 1 end else 1 end)::bigint as worth
         from stock_items s join products p on p.id = s.product_id
        where s.qty > 0 and s.active and p.active and p.created_at < $1::date
          and not exists (select 1 from bills b join bill_items i on i.bill_id = b.id where i.stock_item_id = s.id and b.status = 'ok' and b.bill_date > $1)
          and not exists (select 1 from purchases u join purchase_items i on i.purchase_id = u.id where i.stock_item_id = s.id and u.status = 'ok' and u.received_on > $1)
        order by worth desc nulls last, s.qty desc, s.id limit $2) x order by worth desc nulls last, qty desc, id`, [addDays(ctx.today, -NEEDS.unsold), TOP]);
  return { billing, out, unsold };
}
