import "server-only";
import { ageDues, dueNow, type Aged, type DueNow, type Entry } from "@/lib/dues";
import { itemText, type Method } from "@/lib/labels";
import { find } from "@/lib/search";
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
/** All items on sale, or only some. New bill and New purchase get all, which makes search instant there and keeps the counts at hand. */
export async function catalogue(ctx: Ctx, ids: string[] | null = null): Promise<Item[]> {
  return ctx.tx.many<Item>(
    `select p.id, p.name, p.category, p.brand, p.grade, p.unit, p.dim_unit as "dimUnit", p.word, p.allow_fraction as "allowFraction", p.rate, p.gst_bp as "gstBp", p.hsn,
       json_agg(json_build_object('id', s.id, 'length', s.length, 'width', s.width, 'qty', s.qty, 'low', s.low_level) order by s.length desc nulls last, s.width desc) as sizes
       from products p join stock_items s on s.product_id = p.id and s.active where p.active and ($1::uuid[] is null or p.id = any($1)) group by p.id order by p.category, p.name, p.id`, [ids]);
}

/** What the Stock page can be asked for. `from` counts items, for the next part of the list. */
export type StockAsk = { q?: string; low?: boolean; kind?: string; from?: number };
export type StockPart = { rows: Item[]; more: boolean };
const isLow = (s: Size) => s.low !== null && s.qty <= s.low;
/** Items for the Stock page, a part at a time: a shop can have thousands. Search works as on New bill, so it looks through all of them here. */
export async function stockPart(ctx: Ctx, { q = "", low = false, kind = "", from = 0 }: StockAsk): Promise<StockPart> {
  const at = Math.max(0, from);
  if (q.trim()) {
    const fits = (await catalogue(ctx)).filter((i) => (!kind || i.category === kind) && (!low || i.sizes.some(isLow)));
    return paged(find(q, fits, itemText, at + SIZE + 1).slice(at));
  }
  // Which items first, then their sizes, so the database adds up the sizes of one part only
  const ids = (await ctx.tx.many<{ id: string }>(
    `select p.id from products p where p.active and ($1 = '' or p.category = $1)
        and exists (select 1 from stock_items s where s.product_id = p.id and s.active and (not $2 or s.qty <= s.low_level)) order by p.category, p.name, p.id limit $3 offset $4`, [kind, low, SIZE + 1, at])).map((r) => r.id);
  return paged(await catalogue(ctx, ids));
}
/** What stands above the list of the Stock page. */
export async function stockFacts(ctx: Ctx) {
  const kinds = await ctx.tx.many<{ kind: string }>("select distinct category as kind from products p where active and category <> '' and exists (select 1 from stock_items s where s.product_id = p.id and s.active) order by 1");
  const { n } = await ctx.tx.one<{ n: number }>("select count(*) as n from stock_items s join products p on p.id = s.product_id where p.active and s.active and s.qty <= s.low_level");
  return { kinds: kinds.map((k) => k.kind), low: n };
}

export type Customer = {
  id: string; name: string; phone: string; address: string; gstin: string | null; stateCode: string | null; balance: number; creditLimit: number;
  /** Days they have to pay */
  paymentDays: number;
};
/** Latest buyers first, so the usual names are at hand. */
export async function customers(ctx: Ctx): Promise<Customer[]> {
  return ctx.tx.many<Customer>(
    `select c.id, c.name, c.phone, c.address, c.gstin, c.state_code as "stateCode", c.balance, c.credit_limit as "creditLimit", c.payment_days as "paymentDays"
       from customers c left join (select customer_id, max(created_at) as last from bills group by 1) b on b.customer_id = c.id
      where c.active order by b.last desc nulls last, c.name`);
}
/** `balance` is what the shop owes them. Owners only, like cost */
export type Supplier = { id: string; name: string; phone: string; balance: number | null };
export const suppliers = (ctx: Ctx) => ctx.tx.many<Supplier>("select id, name, phone, case when $1 then balance end as balance from suppliers order by name", [isOwner(ctx)]);

export type Driver = { id: string; name: string; phone: string; vehicles: string[] };
export const drivers = (ctx: Ctx) => ctx.tx.many<Driver>(
  `select d.id, d.name, d.phone, coalesce(array_agg(v.number order by v.created_at) filter (where v.id is not null), '{}') as vehicles
     from drivers d left join vehicles v on v.driver_id = d.id group by d.id order by d.name`);

export type Shop = {
  name: string; address: string; phone: string; gstin: string | null; stateCode: string; billPrefix: string; billFooter: string; defaultCreditLimit: number;
  /** For new parties */
  defaultPaymentDays: number;
  /** Where a worker's request for an OK goes. Empty: they choose in WhatsApp */
  approvalPhone: string;
};
export const shop = (ctx: Ctx) => ctx.tx.one<Shop>(
  `select name, address, phone, gstin, state_code as "stateCode", bill_prefix as "billPrefix", bill_footer as "billFooter", default_credit_limit as "defaultCreditLimit", default_payment_days as "defaultPaymentDays", approval_phone as "approvalPhone"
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

/** One request, for the page behind the link the owner is sent. */
export const approval = (ctx: Ctx, id: string) => ctx.tx.maybe<Waiting & { status: string; by: string; decidedBy: string | null; total: number | null; customerId: string | null; name: string | null; phone: string; balance: number | null; creditLimit: number | null; paymentDays: number | null }>(
  `select a.id, a.headline, a.facts, a.created_at::text as at, a.status, u.name as by, d.name as "decidedBy", a.total, a.customer_id as "customerId", c.name, coalesce(c.phone, '') as phone, c.balance,
     c.credit_limit as "creditLimit", c.payment_days as "paymentDays"
     from approvals a join users u on u.id = a.requested_by left join users d on d.id = a.decided_by left join customers c on c.id = a.customer_id where a.id = $1`, [id]);

/** For the dot on the menu: requests for the owner, answers for a worker. */
export async function pulse(ctx: Ctx): Promise<number> {
  const r = isOwner(ctx)
    ? await ctx.tx.one("select count(*) as n from approvals where status = 'waiting'")
    : await ctx.tx.one("select count(*) as n from approvals where requested_by = $1 and held_id is not null and status in ('allowed', 'refused')", [ctx.user.id]);
  return r.n;
}

export type SaleType = "retail" | "wholesale";
export type BillRow = { id: string; number: string; day: string; name: string; total: number; credit: number; status: string; by: string; saleType: SaleType | null; deliveryDate: string | null };
const like = (q: string | undefined) => (q ?? "").trim().replace(/[\\%_]/g, "\\$&");
const SIZE = 50;
const paged = <T>(rows: T[]) => ({ rows: rows.slice(0, SIZE), more: rows.length > SIZE });
type Filter = { q?: string; day?: string | null; page?: number };
const args = (f: Filter) => [like(f.q), f.day || null, SIZE + 1, Math.max(0, f.page ?? 0) * SIZE];
/** Sales, latest first. Without a day: all of them. */
export async function bills(ctx: Ctx, f: Filter & { type?: SaleType | null }): Promise<{ rows: BillRow[]; more: boolean }> {
  return paged(await ctx.tx.many<BillRow>(
    `select b.id, b.number, b.bill_date as day, b.customer_name as name, b.total, b.credit, b.status, u.name as by, b.sale_type as "saleType", b.delivery_date as "deliveryDate"
       from bills b join users u on u.id = b.created_by
      where ($1 = '' or b.number ilike '%' || $1 || '%' or b.customer_name ilike '%' || $1 || '%' or b.customer_phone like $1 || '%')
        and ($2::date is null or b.bill_date = $2) and ($5::text is null or b.sale_type = $5) order by b.bill_date desc, b.created_at desc limit $3 offset $4`,
    [...args(f), f.type ?? null]));
}
/** The figures on top of a day's sales. */
export const salesOf = (ctx: Ctx, day: string, type: SaleType | null) => ctx.tx.one<{ bills: number; total: number; credit: number }>(
  `select count(*) as bills, coalesce(sum(total), 0)::bigint as total, coalesce(sum(credit), 0)::bigint as credit from bills where bill_date = $1 and status = 'ok' and ($2::text is null or sale_type = $2)`, [day, type]);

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
       b.cgst, b.sgst, b.igst, b.round_off as "roundOff", b.freight, b.other_charge as "otherCharge", b.other_charge_for as "otherChargeFor", b.total, b.paid, b.credit, b.note, b.status,
       b.balance_before as "balanceBefore", b.last_paid as "lastPaid", b.last_paid_on as "lastPaidOn", b.cancel_reason as "cancelReason", b.cancelled_at::text as "cancelledAt",
       b.created_by as "createdBy", u.name as by, a.name as "approvedBy", b.approved_for as "approvedFor", x.name as "cancelledBy", c.phone as "customerPhone",
       b.sale_type as "saleType", b.gst_mode as "gstMode", b.delivery_date as "deliveryDate", b.delivery_at as "deliveryAt", b.driver_id as "driverId", b.driver_name as "driverName", b.driver_phone as "driverPhone", b.vehicle_number as "vehicle"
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
  gross: number; lineDiscount: number; billDiscount: number; taxable: number; cgst: number; sgst: number; igst: number; roundOff: number;
  freight: number; otherCharge: number; otherChargeFor: string; total: number; paid: number; credit: number;
  /** What they owed just before this bill, and their last payment then. Null: a walk-in, or from before this was kept */
  balanceBefore: number | null; lastPaid: number | null; lastPaidOn: string | null;
  note: string; status: string; cancelReason: string | null; cancelledAt: string | null; createdBy: string; by: string; approvedBy: string | null; approvedFor: string | null;
  cancelledBy: string | null; customerPhone: string | null; saleType: SaleType | null; gstMode: "item" | "percent" | "amount" | "none";
  deliveryDate: string | null; deliveryAt: string; driverId: string | null; driverName: string; driverPhone: string; vehicle: string;
};
export type Bill = NonNullable<Awaited<ReturnType<typeof bill>>>;

export async function creditNote(ctx: Ctx, id: string) {
  const n = await ctx.tx.maybe<{ id: string; number: string; day: string; billId: string; reason: string; settle: string; taxable: number; cgst: number; sgst: number; igst: number; roundOff: number; total: number; by: string }>(
    `select n.id, number, note_date as day, bill_id as "billId", reason, settle, taxable, cgst, sgst, igst, round_off as "roundOff", total, u.name as by from credit_notes n join users u on u.id = n.created_by where n.id = $1`, [id]);
  if (!n) return null;
  const items = await ctx.tx.many<{ billItemId: string; qty: number; restock: boolean; taxable: number; cgst: number; sgst: number; igst: number }>(
    `select bill_item_id as "billItemId", qty, restock, taxable, cgst, sgst, igst from credit_note_items where credit_note_id = $1`, [id]);
  return { ...n, items, bill: (await bill(ctx, n.billId))! };
}

export type ReturnRow = { id: string; number: string; day: string; name: string; against: string; total: number; settle: string; by: string };
export const saleReturns = async (ctx: Ctx, f: Filter) => paged(await ctx.tx.many<ReturnRow>(
  `select n.id, n.number, n.note_date as day, b.customer_name as name, b.number as against, n.total, n.settle, u.name as by
     from credit_notes n join bills b on b.id = n.bill_id join users u on u.id = n.created_by
    where ($1 = '' or n.number ilike '%' || $1 || '%' or b.number ilike '%' || $1 || '%' or b.customer_name ilike '%' || $1 || '%') and ($2::date is null or n.note_date = $2)
    order by n.note_date desc, n.seq desc limit $3 offset $4`, args(f)));

/** The part of history that decides how old dues are. */
const ENTRY = `e.entry_date as date, e.amount, e.bill_id as "billId", (e.kind = 'payment_cancel' and e.amount > 0) as undo`;
/** A cancelled direct payment or balance change adds up to nothing, so for the age of dues it never happened. */
const COUNTS = "not exists (select 1 from adjustments x where x.id = e.adjustment_id and x.status = 'cancelled')";

async function ages(ctx: Ctx, ids: string[]): Promise<(id: string) => Aged> {
  const entries = await ctx.tx.many<Entry & { id: string }>(`select e.customer_id as id, ${ENTRY} from customer_entries e where e.customer_id = any($1) and ${COUNTS} order by e.entry_date, e.seq`, [ids]);
  const by = Map.groupBy(entries, (e) => e.id);
  return (id) => ageDues(by.get(id) ?? [], ctx.today);
}
export type DueRow = Customer & { aged: Aged; due: DueNow; lastPaid: string | null };
/** Everyone who owes, oldest dues first. */
export async function dues(ctx: Ctx): Promise<DueRow[]> {
  const owing = (await customers(ctx)).filter((c) => c.balance > 0);
  const ids = owing.map((c) => c.id);
  const age = await ages(ctx, ids);
  const paid = new Map((await ctx.tx.many("select customer_id, max(day)::date as d from (select customer_id, paid_on as day from payments where customer_id = any($1) and direction = 'in' and status = 'ok' union all select customer_id, day from adjustments where customer_id = any($1) and kind = 'direct' and status = 'ok') p group by 1", [ids])).map((p) => [p.customer_id, p.d]));
  return owing.map((c) => { const aged = age(c.id); return { ...c, aged, due: dueNow(aged.dues, c.paymentDays, ctx.today), lastPaid: paid.get(c.id) ?? null }; }).sort((a, b) => b.aged.oldestDays - a.aged.oldestDays || b.balance - a.balance);
}

export type AccountRow = {
  seq: number; day: string; kind: string; amount: number; after: number; billId: string | null; billNumber: string | null; billTotal: number | null; billPaid: number | null; billStatus: string | null;
  paymentId: string | null; paymentNumber: string | null; method: Method | null; note: string; paymentStatus: string | null; atSale: boolean | null; returnId: string | null; returnNumber: string | null; by: string;
  adjustmentId: string | null; adjustmentStatus: string | null; /** Who a direct payment went to */ supplier: string | null;
};
export async function account(ctx: Ctx, id: string) {
  const c = await ctx.tx.maybe<Customer & { active: boolean; opening: number; openingDate: string | null }>(
    `select c.id, c.name, c.phone, c.address, c.gstin, c.state_code as "stateCode", c.balance, c.credit_limit as "creditLimit", c.payment_days as "paymentDays", c.active,
       coalesce((select sum(amount) from customer_entries where customer_id = c.id and kind = 'opening'), 0)::bigint as opening,
       (select min(entry_date) from customer_entries where customer_id = c.id and kind = 'opening') as "openingDate" from customers c where c.id = $1`, [id]);
  if (!c) return null;
  const rows = await ctx.tx.many<AccountRow>(
    `select e.seq, e.entry_date as day, e.kind, e.amount, (sum(e.amount) over (order by e.entry_date, e.seq))::bigint as after, e.bill_id as "billId", b.number as "billNumber", b.total as "billTotal",
       b.paid as "billPaid", b.status as "billStatus", e.payment_id as "paymentId", p.number as "paymentNumber", p.method, coalesce(p.note, a.note, '') as note, p.status as "paymentStatus",
       p.at_sale as "atSale", e.credit_note_id as "returnId", n.number as "returnNumber", u.name as by, e.adjustment_id as "adjustmentId", a.status as "adjustmentStatus", s.name as supplier
       from customer_entries e join users u on u.id = e.user_id left join bills b on b.id = e.bill_id left join payments p on p.id = e.payment_id left join credit_notes n on n.id = e.credit_note_id
       left join adjustments a on a.id = e.adjustment_id left join suppliers s on s.id = a.supplier_id
      where e.customer_id = $1 order by e.entry_date, e.seq`, [id]);
  const entries = await ctx.tx.many<Entry>(`select ${ENTRY} from customer_entries e where e.customer_id = $1 and ${COUNTS} order by e.entry_date, e.seq`, [id]);
  const aged = ageDues(entries, ctx.today);
  return { customer: c, rows, aged, due: dueNow(aged.dues, c.paymentDays, ctx.today) };
}

export type PaymentRow = {
  id: string; number: string | null; direction: "in" | "out"; name: string; customerId: string | null; supplierId: string | null; amount: number; method: Method; day: string; note: string;
  status: string; cancelReason: string | null; by: string; createdBy: string; billNumber: string | null; atSale: boolean; purchaseReturn: string | null;
};
const PAYMENT = `select p.id, p.number, p.direction, coalesce(c.name, s.name, nullif(b.customer_name, ''), 'Walk-in') as name, p.customer_id as "customerId", p.supplier_id as "supplierId", p.amount, p.method, p.paid_on as day,
  p.note, p.status, p.cancel_reason as "cancelReason", u.name as by, p.created_by as "createdBy", b.number as "billNumber", p.at_sale as "atSale", (select number from purchase_returns where id = p.purchase_return_id) as "purchaseReturn"
  from payments p join users u on u.id = p.created_by left join customers c on c.id = p.customer_id left join suppliers s on s.id = p.supplier_id left join bills b on b.id = p.bill_id`;
/** Payments entered on their own, not with a bill. Workers without the right do not see money paid out. */
export const payments = (ctx: Ctx, direction: "in" | "out", day: string | null) => ctx.tx.many<PaymentRow>(
  `${PAYMENT} where p.direction = $1 and not p.at_sale and ($2::date is null or p.paid_on = $2 or (p.created_at at time zone 'Asia/Kolkata')::date = $2) order by p.created_at desc, p.line_no limit 200`, [direction, day]);
export const payment = (ctx: Ctx, id: string) => ctx.tx.maybe<PaymentRow & { after: number | null }>(`select x.*, (select balance from customers where id = x."customerId") as after from (${PAYMENT}) x where x.id = $1`, [id]);

export type DirectRow = { id: string; day: string; amount: number; customerId: string; customer: string; supplierId: string; supplier: string; note: string; status: string; cancelReason: string | null; by: string };
/** Parties who paid a supplier directly, by the day it was paid or typed in. */
export const directPayments = (ctx: Ctx, day: string) => ctx.tx.many<DirectRow>(
  `select a.id, a.day, a.amount, a.customer_id as "customerId", c.name as customer, a.supplier_id as "supplierId", s.name as supplier, a.note, a.status, a.cancel_reason as "cancelReason", u.name as by
     from adjustments a join customers c on c.id = a.customer_id join suppliers s on s.id = a.supplier_id join users u on u.id = a.created_by
    where a.kind = 'direct' and (a.day = $1 or (a.created_at at time zone 'Asia/Kolkata')::date = $1) order by a.created_at desc limit 200`, [day]);

export type LastPrice = { rate: number; day: string };
/** What a party paid last for each item, by product. A price with an old discount on it is counted after the discount. */
export async function lastPrices(ctx: Ctx, customerId: string): Promise<Record<string, LastPrice>> {
  const rows = await ctx.tx.many<LastPrice & { id: string }>(
    `select distinct on (i.product_id) i.product_id as id, b.bill_date as day, (case when i.gross > 0 then round(i.rate::numeric * i.taxable / i.gross) else i.rate end)::bigint as rate
       from bills b join bill_items i on i.bill_id = b.id where b.customer_id = $1 and b.status = 'ok' order by i.product_id, b.bill_date desc, b.created_at desc, i.line_no desc`, [customerId]);
  return Object.fromEntries(rows.map(({ id, rate, day }) => [id, { rate, day }]));
}

export type SupplierEntry = { seq: number; day: string; kind: string; amount: number; after: number; purchaseId: string | null; purchase: string | null; returnId: string | null; ret: string | null; paymentId: string | null; payment: string | null; method: Method | null; note: string; by: string; adjustmentId: string | null; adjustmentStatus: string | null; /** Who paid, for a direct payment */ customer: string | null };
export async function supplierPage(ctx: Ctx, id: string) {
  const own = isOwner(ctx);
  const s = await ctx.tx.maybe<Supplier & { address: string; gstin: string | null; opening: number | null }>(
    `select id, name, phone, address, gstin, case when $2 then balance end as balance,
       case when $2 then coalesce((select sum(amount) from supplier_entries where supplier_id = s.id and kind = 'opening'), 0)::bigint end as opening from suppliers s where id = $1`, [id, own]);
  if (!s) return null;
  return {
    supplier: s, goods: (await purchases(ctx, { supplierId: id })).rows,
    entries: own ? await ctx.tx.many<SupplierEntry>(
      `select e.seq, e.entry_date as day, e.kind, e.amount, (sum(e.amount) over (order by e.entry_date, e.seq))::bigint as after, e.purchase_id as "purchaseId", u.number as purchase,
         e.purchase_return_id as "returnId", r.number as ret, e.payment_id as "paymentId", p.number as payment, p.method, coalesce(p.note, a.note, '') as note, w.name as by, e.adjustment_id as "adjustmentId", a.status as "adjustmentStatus", c.name as customer
         from supplier_entries e join users w on w.id = e.user_id left join purchases u on u.id = e.purchase_id left join purchase_returns r on r.id = e.purchase_return_id left join payments p on p.id = e.payment_id
         left join adjustments a on a.id = e.adjustment_id left join customers c on c.id = a.customer_id
        where e.supplier_id = $1 order by e.entry_date desc, e.seq desc limit 300`, [id]) : [],
    payments: await ctx.tx.many<PaymentRow>(`${PAYMENT} where p.supplier_id = $1 order by p.paid_on desc, p.created_at desc limit 200`, [id]),
  };
}

export type PurchaseRow = { id: string; number: string | null; supplier: string; billNo: string; day: string; items: number; missing: number | null; total: number | null; status: string; by: string };
/** Purchases, latest first. The total and missing rates are for owners only. */
export const purchases = async (ctx: Ctx, f: Filter & { supplierId?: string | null }) => paged(await ctx.tx.many<PurchaseRow>(
  `select u.id, u.number, s.name as supplier, u.supplier_bill_no as "billNo", u.received_on as day, u.status, w.name as by, count(i.id) as items,
     case when $6 then count(i.id) filter (where i.cost is null) end as missing, case when $6 then u.total end as total
     from purchases u join suppliers s on s.id = u.supplier_id join users w on w.id = u.created_by join purchase_items i on i.purchase_id = u.id
    where ($1 = '' or u.number ilike '%' || $1 || '%' or u.supplier_bill_no ilike '%' || $1 || '%' or s.name ilike '%' || $1 || '%') and ($2::date is null or u.received_on = $2) and ($5::uuid is null or u.supplier_id = $5)
    group by u.id, s.name, w.name order by u.received_on desc, u.created_at desc limit $3 offset $4`, [...args(f), f.supplierId ?? null, isOwner(ctx)]));
export const purchasesOf = (ctx: Ctx, day: string) => ctx.tx.one<{ n: number; total: number | null }>(
  "select count(*) as n, case when $2 then coalesce(sum(total), 0)::bigint end as total from purchases where received_on = $1 and status = 'ok'", [day, isOwner(ctx)]);

export type PurchaseLine = { id: string; name: string; length: number | null; width: number | null; dimUnit: string | null; unit: string; word: string; allowFraction: boolean; qty: number; back: number; here: number; cost: number | null };
export type PurchaseHead = {
  id: string; number: string | null; supplierId: string; supplier: string; billNo: string; day: string; note: string; status: string; reason: string | null; by: string;
  gstMode: "percent" | "amount" | "none" | null; gstBp: number | null; taxable: number | null; gst: number | null; roundOff: number | null; total: number | null;
};
export async function purchase(ctx: Ctx, id: string) {
  const own = isOwner(ctx);
  const head = await ctx.tx.maybe<PurchaseHead>(
    `select u.id, u.number, u.supplier_id as "supplierId", s.name as supplier, u.supplier_bill_no as "billNo", u.received_on as day, u.note, u.status, u.cancel_reason as reason, w.name as by,
       case when $2 then u.gst_mode end as "gstMode", case when $2 then u.gst_bp end as "gstBp", case when $2 then u.taxable end as taxable, case when $2 then u.gst end as gst, case when $2 then u.round_off end as "roundOff", case when $2 then u.total end as total
       from purchases u join suppliers s on s.id = u.supplier_id join users w on w.id = u.created_by where u.id = $1`, [id, own]);
  if (!head) return null;
  const lines = await ctx.tx.many<PurchaseLine>(
    `select i.id, p.name, s.length, s.width, p.dim_unit as "dimUnit", p.unit, p.word, p.allow_fraction as "allowFraction", i.qty, s.qty as here, case when $2 then i.cost end as cost,
       coalesce((select sum(r.qty) from purchase_return_items r where r.purchase_item_id = i.id), 0) as back
       from purchase_items i join stock_items s on s.id = i.stock_item_id join products p on p.id = s.product_id where i.purchase_id = $1 order by i.line_no`, [id, own]);
  const returns = await ctx.tx.many<{ id: string; number: string; day: string; total: number | null; settle: string; by: string }>(
    `select r.id, r.number, r.return_date as day, case when $2 then r.total end as total, r.settle, u.name as by from purchase_returns r join users u on u.id = r.created_by where r.purchase_id = $1 order by r.seq`, [id, own]);
  return { ...head, lines, returns };
}

/** Goods sent back to suppliers. Owners only, since the total is what they cost. */
export const purchaseReturns = async (ctx: Ctx, f: Filter) => paged(!isOwner(ctx) ? [] : await ctx.tx.many<ReturnRow>(
  `select r.id, r.number, r.return_date as day, s.name, coalesce(p.number, '') as against, r.total, r.settle, u.name as by
     from purchase_returns r join suppliers s on s.id = r.supplier_id join purchases p on p.id = r.purchase_id join users u on u.id = r.created_by
    where ($1 = '' or r.number ilike '%' || $1 || '%' or p.number ilike '%' || $1 || '%' or s.name ilike '%' || $1 || '%') and ($2::date is null or r.return_date = $2)
    order by r.return_date desc, r.seq desc limit $3 offset $4`, args(f)));
export async function purchaseReturn(ctx: Ctx, id: string) {
  if (!isOwner(ctx)) return null;
  const n = await ctx.tx.maybe<{ id: string; number: string; day: string; purchaseId: string; reason: string; settle: string; taxable: number; gst: number; roundOff: number; total: number; by: string }>(
    `select r.id, r.number, r.return_date as day, r.purchase_id as "purchaseId", r.reason, r.settle, r.taxable, r.gst, r.round_off as "roundOff", r.total, u.name as by
       from purchase_returns r join users u on u.id = r.created_by where r.id = $1`, [id]);
  if (!n) return null;
  const items = await ctx.tx.many<{ itemId: string; qty: number; taxable: number; gst: number }>(`select purchase_item_id as "itemId", qty, taxable, gst from purchase_return_items where purchase_return_id = $1`, [id]);
  return { ...n, items, purchase: (await purchase(ctx, n.purchaseId))! };
}

export type Movement = { seq: number; at: string; delta: number; after: number; kind: string; reason: string; by: string; length: number | null; width: number | null; billId: string | null; billNumber: string | null; purchaseId: string | null; purchaseNumber: string | null; purchaseReturnId: string | null; returnId: string | null };
export async function product(ctx: Ctx, id: string) {
  const p = await ctx.tx.maybe<Omit<Item, "sizes"> & { thicknessMm: number | null; uqc: string; active: boolean; lastCost: number | null }>(
    `select id, name, category, brand, grade, unit, dim_unit as "dimUnit", word, allow_fraction as "allowFraction", rate, gst_bp as "gstBp", hsn, thickness_mm as "thicknessMm", uqc, active,
       case when $2 then last_cost end as "lastCost" from products where id = $1`, [id, isOwner(ctx)]);
  if (!p) return null;
  const sizes = await ctx.tx.many<Size>("select id, length, width, qty, low_level as low from stock_items where product_id = $1 and active order by length desc nulls last, width desc", [id]);
  const moves = await ctx.tx.many<Movement>(
    `select m.seq, m.at::text as at, m.delta, m.qty_after as after, m.kind, m.reason, u.name as by, s.length, s.width, m.bill_id as "billId", b.number as "billNumber", m.purchase_id as "purchaseId", u2.number as "purchaseNumber", m.purchase_return_id as "purchaseReturnId", m.credit_note_id as "returnId"
       from stock_movements m join stock_items s on s.id = m.stock_item_id join users u on u.id = m.user_id left join bills b on b.id = m.bill_id left join purchases u2 on u2.id = m.purchase_id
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
  const money = await ctx.tx.many<{ atSale: boolean; supplier: boolean; direction: string; method: Method; amount: number }>(
    `select at_sale as "atSale", supplier_id is not null as supplier, direction, method, sum(amount * ((paid_on = $1)::int - coalesce((cancelled_on = $1)::int, 0)))::bigint as amount
       from payments where paid_on = $1 or cancelled_on = $1 group by 1, 2, 3, 4`, [d]);
  const sum = (f: (m: (typeof money)[0]) => boolean) => money.filter(f).reduce((a, m) => a + m.amount, 0);
  const returns = await ctx.tx.one<{ n: number; total: number }>("select count(*) as n, coalesce(sum(total), 0)::bigint as total from credit_notes where note_date = $1", [d]);
  // Never touched the drawer or the bank
  const { direct } = await ctx.tx.one<{ direct: number }>("select coalesce(sum(amount), 0)::bigint as direct from adjustments where kind = 'direct' and status = 'ok' and day = $1", [d]);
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
    ...sales, returns, direct, closing, start, startKnown: !!before || !!closing, moved, drawer: start + moved,
    saleCash: sum((m) => m.atSale && m.method === "cash"), saleBank: sum((m) => m.atSale && m.method !== "cash"),
    supplierIn: sum((m) => m.supplier && m.direction === "in"), supplierCash: sum((m) => m.supplier && m.direction === "in" && m.method === "cash"),
    duesIn: sum((m) => !m.atSale && !m.supplier && m.direction === "in"), duesCash: sum((m) => !m.atSale && !m.supplier && m.direction === "in" && m.method === "cash"),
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
