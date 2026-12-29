import "server-only";
import { ageDues, type Aged, type Entry } from "@/lib/dues";
import type { Method } from "@/lib/labels";
import { cashMoved } from "./actions/money";
import { isOwner, type Ctx } from "./context";

/**
 * Everything the pages read. Cost is owner-only: a query that returns cost checks isOwner itself,
 * so a page cannot leak it by mistake.
 */

export type Size = { id: string; length: number | null; width: number | null; qty: number; low: number | null };
export type Item = {
  id: string; name: string; category: string; brand: string; grade: string; unit: "sqft" | "each"; dimUnit: "ft" | "in" | null; word: string;
  allowFraction: boolean; rate: number; gstBp: number; hsn: string; sizes: Size[];
};
/** All items on sale. Small enough for a shop to send whole, which makes search instant. */
export async function catalogue(ctx: Ctx): Promise<Item[]> {
  return ctx.tx.many<Item>(
    `select p.id, p.name, p.category, p.brand, p.grade, p.unit, p.dim_unit as "dimUnit", p.word, p.allow_fraction as "allowFraction", p.rate, p.gst_bp as "gstBp", p.hsn,
       json_agg(json_build_object('id', s.id, 'length', s.length, 'width', s.width, 'qty', s.qty, 'low', s.low_level) order by s.length desc nulls last, s.width desc) as sizes
       from products p join stock_items s on s.product_id = p.id and s.active where p.active group by p.id order by p.category, p.name`);
}

export type Customer = {
  id: string; name: string; phone: string; address: string; gstin: string | null; stateCode: string | null; balance: number; creditLimit: number;
};
/** Latest buyers first, so the usual names are at hand. */
export async function customers(ctx: Ctx): Promise<Customer[]> {
  return ctx.tx.many<Customer>(
    `select c.id, c.name, c.phone, c.address, c.gstin, c.state_code as "stateCode", c.balance, c.credit_limit as "creditLimit"
       from customers c left join (select customer_id, max(created_at) as last from bills group by 1) b on b.customer_id = c.id
      where c.active order by b.last desc nulls last, c.name`);
}
export type Supplier = { id: string; name: string; phone: string };
export const suppliers = (ctx: Ctx) => ctx.tx.many<Supplier>("select id, name, phone from suppliers order by name");

export type Shop = {
  name: string; address: string; phone: string; gstin: string | null; stateCode: string; billPrefix: string; billFooter: string; defaultCreditLimit: number;
  /** New bills stop when a payment is due for longer. Null: no such rule */
  maxDueDays: number | null;
};
export const shop = (ctx: Ctx) => ctx.tx.one<Shop>(
  `select name, address, phone, gstin, state_code as "stateCode", bill_prefix as "billPrefix", bill_footer as "billFooter", default_credit_limit as "defaultCreditLimit", max_due_days as "maxDueDays"
     from businesses where id = $1`, [ctx.businessId]);

export type Held = { id: string; label: string; total: number; draft: Record<string, unknown>; by: string; at: string; approvalId: string | null; approval: string | null };
/** Workers see their own held bills, the owner sees all. */
export const heldBills = (ctx: Ctx) => ctx.tx.many<Held>(
  `select h.id, h.label, h.total, h.draft, u.name as by, h.created_at::text as at, a.id as "approvalId", a.status as approval
     from held_bills h join users u on u.id = h.user_id
     left join lateral (select id, status from approvals where held_id = h.id order by created_at desc limit 1) a on true
    where $1 or h.user_id = $2 order by h.created_at desc limit 50`, [isOwner(ctx), ctx.user.id]);

export type Waiting = { id: string; headline: string; facts: string; at: string };
export const waitingApprovals = (ctx: Ctx) =>
  ctx.tx.many<Waiting>("select id, headline, facts, created_at::text as at from approvals where status = 'waiting' order by created_at");

/** For the dot on the menu: requests for the owner, answers for a worker. */
export async function pulse(ctx: Ctx): Promise<number> {
  const r = isOwner(ctx)
    ? await ctx.tx.one("select count(*) as n from approvals where status = 'waiting'")
    : await ctx.tx.one("select count(*) as n from approvals where requested_by = $1 and held_id is not null and status in ('allowed', 'refused')", [ctx.user.id]);
  return r.n;
}

export type BillRow = { id: string; number: string; day: string; name: string; total: number; credit: number; status: string; by: string };
export async function bills(ctx: Ctx, f: { q?: string; day?: string; page?: number }): Promise<{ rows: BillRow[]; more: boolean }> {
  const size = 50, q = (f.q ?? "").trim(), page = Math.max(0, f.page ?? 0);
  const rows = await ctx.tx.many<BillRow>(
    `select b.id, b.number, b.bill_date as day, b.customer_name as name, b.total, b.credit, b.status, u.name as by
       from bills b join users u on u.id = b.created_by
      where ($1 = '' or b.number ilike '%' || $1 || '%' or b.customer_name ilike '%' || $1 || '%' or b.customer_phone like $1 || '%')
        and ($2::date is null or b.bill_date = $2) order by b.created_at desc limit $3 offset $4`,
    [q.replace(/[\\%_]/g, "\\$&"), f.day || null, size + 1, page * size]);
  return { rows: rows.slice(0, size), more: rows.length > size };
}

export type BillLine = {
  id: string; productId: string; stockItemId: string | null; stockQty: number; cut: boolean; name: string; hsn: string; unit: "sqft" | "each"; word: string; uqc: string;
  dimUnit: "ft" | "in" | null; length: number | null; width: number | null; qty: number; rate: number; gross: number; discount: number; billDiscount: number;
  taxable: number; gstBp: number; cgst: number; sgst: number; igst: number; back: number;
};
export type BillPayment = { id: string; number: string | null; direction: "in" | "out"; amount: number; method: Method; day: string; note: string; atSale: boolean; status: string; creditNoteId: string | null };
export type CreditNote = { id: string; number: string; day: string; total: number; settle: string; by: string };
export async function bill(ctx: Ctx, id: string) {
  const b = await ctx.tx.maybe(
    `select b.id, b.number, b.bill_date as day, b.created_at::text as at, b.customer_id as "customerId", b.customer_name as name, b.customer_phone as phone, b.customer_address as address,
       b.customer_gstin as gstin, b.place_state as "placeState", b.inter_state as "interState", b.gross, b.line_discount as "lineDiscount", b.bill_discount as "billDiscount", b.taxable,
       b.cgst, b.sgst, b.igst, b.round_off as "roundOff", b.total, b.paid, b.credit, b.note, b.status, b.cancel_reason as "cancelReason", b.cancelled_at::text as "cancelledAt",
       b.created_by as "createdBy", u.name as by, a.name as "approvedBy", b.approved_for as "approvedFor", x.name as "cancelledBy", c.phone as "customerPhone"
       from bills b join users u on u.id = b.created_by left join users a on a.id = b.approved_by left join users x on x.id = b.cancelled_by left join customers c on c.id = b.customer_id
      where b.id = $1`, [id]);
  if (!b) return null;
  const lines = await ctx.tx.many<BillLine>(
    `select i.id, i.product_id as "productId", i.stock_item_id as "stockItemId", i.stock_qty as "stockQty", i.cut, i.name, i.hsn, i.unit, i.word, i.uqc, i.dim_unit as "dimUnit", i.length, i.width,
       i.qty, i.rate, i.gross, i.discount, i.bill_discount as "billDiscount", i.taxable, i.gst_bp as "gstBp", i.cgst, i.sgst, i.igst,
       coalesce((select sum(r.qty) from credit_note_items r where r.bill_item_id = i.id), 0) as back
       from bill_items i where i.bill_id = $1 order by i.line_no`, [id]);
  const payments = await ctx.tx.many<BillPayment>(
    `select id, number, direction, amount, method, paid_on as day, note, at_sale as "atSale", status, credit_note_id as "creditNoteId" from payments where bill_id = $1 order by created_at, line_no`, [id]);
  const returns = await ctx.tx.many<CreditNote>(
    `select n.id, n.number, n.note_date as day, n.total, n.settle, u.name as by from credit_notes n join users u on u.id = n.created_by where n.bill_id = $1 order by n.seq`, [id]);
  return { ...(b as BillHead), lines, payments, returns };
}
export type BillHead = {
  id: string; number: string; day: string; at: string; customerId: string | null; name: string; phone: string; address: string; gstin: string | null; placeState: string; interState: boolean;
  gross: number; lineDiscount: number; billDiscount: number; taxable: number; cgst: number; sgst: number; igst: number; roundOff: number; total: number; paid: number; credit: number;
  note: string; status: string; cancelReason: string | null; cancelledAt: string | null; createdBy: string; by: string; approvedBy: string | null; approvedFor: string | null;
  cancelledBy: string | null; customerPhone: string | null;
};
export type Bill = NonNullable<Awaited<ReturnType<typeof bill>>>;

export async function creditNote(ctx: Ctx, id: string) {
  const n = await ctx.tx.maybe<{ id: string; number: string; day: string; billId: string; reason: string; settle: string; taxable: number; cgst: number; sgst: number; igst: number; roundOff: number; total: number }>(
    `select id, number, note_date as day, bill_id as "billId", reason, settle, taxable, cgst, sgst, igst, round_off as "roundOff", total from credit_notes where id = $1`, [id]);
  if (!n) return null;
  const items = await ctx.tx.many<{ billItemId: string; qty: number; taxable: number; cgst: number; sgst: number; igst: number }>(
    `select bill_item_id as "billItemId", qty, taxable, cgst, sgst, igst from credit_note_items where credit_note_id = $1`, [id]);
  return { ...n, items, bill: (await bill(ctx, n.billId))! };
}

/** The part of history that decides how old dues are. */
const ENTRY = `e.entry_date as date, e.amount, e.bill_id as "billId", (e.kind = 'payment_cancel' and e.amount > 0) as undo`;

async function ages(ctx: Ctx, ids: string[]): Promise<(id: string) => Aged> {
  const entries = await ctx.tx.many<Entry & { id: string }>(`select e.customer_id as id, ${ENTRY} from customer_entries e where e.customer_id = any($1) order by e.entry_date, e.seq`, [ids]);
  const by = Map.groupBy(entries, (e) => e.id);
  return (id) => ageDues(by.get(id) ?? [], ctx.today);
}
/** Age in days of the oldest unpaid due. */
export const oldestDue = async (ctx: Ctx, id: string) => (await ages(ctx, [id]))(id).oldestDays;

export type Buyer = Customer & { oldestDays: number };
/** Customers for the bill screen, which shows who is blocked. */
export async function buyers(ctx: Ctx): Promise<Buyer[]> {
  const all = await customers(ctx), age = await ages(ctx, all.filter((c) => c.balance > 0).map((c) => c.id));
  return all.map((c) => ({ ...c, oldestDays: c.balance > 0 ? age(c.id).oldestDays : 0 }));
}

export type DueRow = Customer & { aged: Aged; lastPaid: string | null };
/** Everyone who owes, oldest dues first. */
export async function dues(ctx: Ctx): Promise<DueRow[]> {
  const owing = (await customers(ctx)).filter((c) => c.balance > 0);
  const ids = owing.map((c) => c.id);
  const age = await ages(ctx, ids);
  const paid = new Map((await ctx.tx.many("select customer_id, max(paid_on)::date as d from payments where customer_id = any($1) and direction = 'in' and status = 'ok' group by 1", [ids])).map((p) => [p.customer_id, p.d]));
  return owing.map((c) => ({ ...c, aged: age(c.id), lastPaid: paid.get(c.id) ?? null })).sort((a, b) => b.aged.oldestDays - a.aged.oldestDays || b.balance - a.balance);
}

export type AccountRow = {
  seq: number; day: string; kind: string; amount: number; after: number; billId: string | null; billNumber: string | null; billTotal: number | null; billPaid: number | null; billStatus: string | null;
  paymentId: string | null; paymentNumber: string | null; method: Method | null; note: string; paymentStatus: string | null; atSale: boolean | null; returnId: string | null; returnNumber: string | null; by: string;
};
export async function account(ctx: Ctx, id: string) {
  const c = await ctx.tx.maybe<Customer & { active: boolean; opening: number; openingDate: string | null }>(
    `select c.id, c.name, c.phone, c.address, c.gstin, c.state_code as "stateCode", c.balance, c.credit_limit as "creditLimit", c.active,
       coalesce((select sum(amount) from customer_entries where customer_id = c.id and kind = 'opening'), 0)::bigint as opening,
       (select min(entry_date) from customer_entries where customer_id = c.id and kind = 'opening') as "openingDate" from customers c where c.id = $1`, [id]);
  if (!c) return null;
  const rows = await ctx.tx.many<AccountRow>(
    `select e.seq, e.entry_date as day, e.kind, e.amount, (sum(e.amount) over (order by e.entry_date, e.seq))::bigint as after, e.bill_id as "billId", b.number as "billNumber", b.total as "billTotal",
       b.paid as "billPaid", b.status as "billStatus", e.payment_id as "paymentId", p.number as "paymentNumber", p.method, coalesce(p.note, '') as note, p.status as "paymentStatus",
       p.at_sale as "atSale", e.credit_note_id as "returnId", n.number as "returnNumber", u.name as by
       from customer_entries e join users u on u.id = e.user_id left join bills b on b.id = e.bill_id left join payments p on p.id = e.payment_id left join credit_notes n on n.id = e.credit_note_id
      where e.customer_id = $1 order by e.entry_date, e.seq`, [id]);
  const entries = await ctx.tx.many<Entry>(`select ${ENTRY} from customer_entries e where e.customer_id = $1 order by e.entry_date, e.seq`, [id]);
  return { customer: c, rows, aged: ageDues(entries, ctx.today) };
}

export type PaymentRow = {
  id: string; number: string | null; direction: "in" | "out"; name: string; customerId: string | null; supplierId: string | null; amount: number; method: Method; day: string; note: string;
  status: string; cancelReason: string | null; by: string; createdBy: string; billNumber: string | null; atSale: boolean;
};
const PAYMENT = `select p.id, p.number, p.direction, coalesce(c.name, s.name, nullif(b.customer_name, ''), 'Walk-in') as name, p.customer_id as "customerId", p.supplier_id as "supplierId", p.amount, p.method, p.paid_on as day,
  p.note, p.status, p.cancel_reason as "cancelReason", u.name as by, p.created_by as "createdBy", b.number as "billNumber", p.at_sale as "atSale"
  from payments p join users u on u.id = p.created_by left join customers c on c.id = p.customer_id left join suppliers s on s.id = p.supplier_id left join bills b on b.id = p.bill_id`;
/** Payments entered on their own, not with a bill. Workers without the right do not see money paid out. */
export const payments = (ctx: Ctx, direction: "in" | "out", day: string | null) => ctx.tx.many<PaymentRow>(
  `${PAYMENT} where p.direction = $1 and not p.at_sale and ($2::date is null or p.paid_on = $2 or (p.created_at at time zone 'Asia/Kolkata')::date = $2) order by p.created_at desc, p.line_no limit 200`, [direction, day]);
export const payment = (ctx: Ctx, id: string) => ctx.tx.maybe<PaymentRow & { after: number | null }>(`select x.*, (select balance from customers where id = x."customerId") as after from (${PAYMENT}) x where x.id = $1`, [id]);

export async function supplierPage(ctx: Ctx, id: string) {
  const s = await ctx.tx.maybe<Supplier & { address: string; gstin: string | null }>("select id, name, phone, address, gstin from suppliers where id = $1", [id]);
  if (!s) return null;
  return {
    supplier: s, goods: await goodsIn(ctx, id),
    payments: await ctx.tx.many<PaymentRow>(`${PAYMENT} where p.supplier_id = $1 order by p.paid_on desc, p.created_at desc limit 200`, [id]),
  };
}

export type GoodsRow = { id: string; supplier: string; billNo: string; day: string; items: number; missing: number | null; status: string; by: string };
export const goodsIn = (ctx: Ctx, supplierId: string | null = null) => ctx.tx.many<GoodsRow>(
  `select u.id, s.name as supplier, u.supplier_bill_no as "billNo", u.received_on as day, u.status, w.name as by, count(i.id) as items,
     case when $2 then count(i.id) filter (where i.cost is null) end as missing
     from purchases u join suppliers s on s.id = u.supplier_id join users w on w.id = u.created_by join purchase_items i on i.purchase_id = u.id
    where $1::uuid is null or u.supplier_id = $1 group by u.id, s.name, w.name order by u.received_on desc, u.created_at desc limit 200`, [supplierId, isOwner(ctx)]);

export type GoodsLine = { id: string; name: string; length: number | null; width: number | null; dimUnit: string | null; unit: string; word: string; qty: number; cost: number | null };
export async function goodsInPage(ctx: Ctx, id: string) {
  const head = await ctx.tx.maybe<{ id: string; supplierId: string; supplier: string; billNo: string; day: string; note: string; status: string; reason: string | null; by: string }>(
    `select u.id, u.supplier_id as "supplierId", s.name as supplier, u.supplier_bill_no as "billNo", u.received_on as day, u.note, u.status, u.cancel_reason as reason, w.name as by
       from purchases u join suppliers s on s.id = u.supplier_id join users w on w.id = u.created_by where u.id = $1`, [id]);
  if (!head) return null;
  const lines = await ctx.tx.many<GoodsLine>(
    `select i.id, p.name, s.length, s.width, p.dim_unit as "dimUnit", p.unit, p.word, i.qty, case when $2 then i.cost end as cost
       from purchase_items i join stock_items s on s.id = i.stock_item_id join products p on p.id = s.product_id where i.purchase_id = $1 order by i.line_no`, [id, isOwner(ctx)]);
  return { ...head, lines };
}

export type Movement = { seq: number; at: string; delta: number; after: number; kind: string; reason: string; by: string; length: number | null; width: number | null; billId: string | null; billNumber: string | null; purchaseId: string | null };
export async function product(ctx: Ctx, id: string) {
  const p = await ctx.tx.maybe<Omit<Item, "sizes"> & { thicknessMm: number | null; uqc: string; active: boolean; lastCost: number | null }>(
    `select id, name, category, brand, grade, unit, dim_unit as "dimUnit", word, allow_fraction as "allowFraction", rate, gst_bp as "gstBp", hsn, thickness_mm as "thicknessMm", uqc, active,
       case when $2 then last_cost end as "lastCost" from products where id = $1`, [id, isOwner(ctx)]);
  if (!p) return null;
  const sizes = await ctx.tx.many<Size>("select id, length, width, qty, low_level as low from stock_items where product_id = $1 and active order by length desc nulls last, width desc", [id]);
  const moves = await ctx.tx.many<Movement>(
    `select m.seq, m.at::text as at, m.delta, m.qty_after as after, m.kind, m.reason, u.name as by, s.length, s.width, m.bill_id as "billId", b.number as "billNumber", m.purchase_id as "purchaseId"
       from stock_movements m join stock_items s on s.id = m.stock_item_id join users u on u.id = m.user_id left join bills b on b.id = m.bill_id
      where s.product_id = $1 order by m.seq desc limit 100`, [id]);
  return { ...p, sizes, moves };
}

/** Kinds and makes already used, offered while adding an item. */
export const productWords = (ctx: Ctx) => ctx.tx.one<{ categories: string[]; brands: string[]; grades: string[] }>(
  `select coalesce(array_agg(distinct category) filter (where category <> ''), '{}') as categories, coalesce(array_agg(distinct brand) filter (where brand <> ''), '{}') as brands,
     coalesce(array_agg(distinct grade) filter (where grade <> ''), '{}') as grades from products`);

export async function day(ctx: Ctx, d: string) {
  const sales = await ctx.tx.one<{ sold: number; bills: number; credit: number; creditors: number }>(
    `select coalesce(sum(total), 0)::bigint as sold, count(*) as bills, coalesce(sum(credit), 0)::bigint as credit, count(distinct customer_id) filter (where credit > 0) as creditors
       from bills where bill_date = $1 and status = 'ok'`, [d]);
  // A payment counts on its day. If it was cancelled the same day it never happened, later it is taken off on the day of cancelling
  const money = await ctx.tx.many<{ atSale: boolean; direction: string; method: Method; amount: number }>(
    `select at_sale as "atSale", direction, method, sum(amount * ((paid_on = $1)::int - coalesce((cancelled_on = $1)::int, 0)))::bigint as amount
       from payments where paid_on = $1 or cancelled_on = $1 group by 1, 2, 3`, [d]);
  const sum = (f: (m: (typeof money)[0]) => boolean) => money.filter(f).reduce((a, m) => a + m.amount, 0);
  const returns = await ctx.tx.one<{ n: number; total: number }>("select count(*) as n, coalesce(sum(total), 0)::bigint as total from credit_notes where note_date = $1", [d]);
  const closing = await ctx.tx.maybe<{ openingCash: number; expected: number; counted: number; left: number; note: string; by: string }>(
    `select opening_cash as "openingCash", expected, counted, left_in_drawer as left, d.note, u.name as by from day_closings d join users u on u.id = d.closed_by where day = $1`, [d]);
  const before = await ctx.tx.maybe<{ left: number; day: string }>("select left_in_drawer as left, day from day_closings where day < $1 order by day desc limit 1", [d]);
  // Cash that moved on days nobody closed is still in the drawer
  const between = before ? (await ctx.tx.one(
    `select coalesce(sum(case when direction = 'in' then amount else -amount end * ((paid_on > $1 and paid_on < $2)::int - coalesce((cancelled_on > $1 and cancelled_on < $2)::int, 0))), 0)::bigint as n
       from payments where method = 'cash' and ((paid_on > $1 and paid_on < $2) or (cancelled_on > $1 and cancelled_on < $2))`, [before.day, d])).n as number : 0;
  const start = closing?.openingCash ?? (before ? Math.max(0, before.left + between) : 0);
  const moved = await cashMoved(ctx.tx, d);
  return {
    ...sales, returns, closing, start, startKnown: !!before || !!closing, moved, drawer: start + moved,
    saleCash: sum((m) => m.atSale && m.method === "cash"), saleBank: sum((m) => m.atSale && m.method !== "cash"),
    duesIn: sum((m) => !m.atSale && m.direction === "in"), duesCash: sum((m) => !m.atSale && m.direction === "in" && m.method === "cash"),
    out: sum((m) => m.direction === "out"), outCash: sum((m) => m.direction === "out" && m.method === "cash"),
  };
}

export type LogRow = { seq: number; at: string; by: string; action: string; summary: string; link: string };
export const changes = (ctx: Ctx, f: { q?: string; before?: number }) => ctx.tx.many<LogRow>(
  `select seq, at::text as at, user_name as by, action, summary, link from change_log
    where ($1 = '' or summary ilike '%' || $1 || '%' or user_name ilike '%' || $1 || '%') and ($2::bigint is null or seq < $2) order by seq desc limit 100`,
  [(f.q ?? "").replace(/[\\%_]/g, "\\$&"), f.before ?? null]);

export type Worker = { id: string; name: string; maxDiscountBp: number; maxCreditPerBill: number | null; canPayOut: boolean; active: boolean };
export const workers = (ctx: Ctx) => ctx.tx.many<Worker>(
  `select id, name, max_discount_bp as "maxDiscountBp", max_credit_per_bill as "maxCreditPerBill", can_pay_out as "canPayOut", active from users where role = 'worker' order by active desc, name`);
export type Device = { id: string; label: string; at: string; last: string | null };
export const devices = (ctx: Ctx) => ctx.tx.many<Device>(
  `select d.id, d.label, d.created_at::text as at, max(s.created_at)::text as last from devices d left join sessions s on s.device_id = d.id where d.revoked_at is null group by d.id order by last desc nulls last`);

/** Backups are made by hand, at least once a week (docs/DEPLOY.md). */
export const lastBackup = (ctx: Pick<Ctx, "tx">) => ctx.tx.maybe<{ at: string; late: boolean }>("select at::text as at, at < now() - interval '7 days' as late from system_status where key = 'backup'");
export const lowStock = async (ctx: Ctx) => (await catalogue(ctx)).flatMap((p) => p.sizes.filter((s) => s.low != null && s.qty <= s.low).map((size) => ({ item: p, size })));
