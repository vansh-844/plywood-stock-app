import "server-only";
import { z } from "zod";
import { overLimit } from "@/lib/block";
import { calcBill, goodsOf, returnShare, toRupee, type LineInput } from "@/lib/bill-math";
import { fullDay } from "@/lib/dates";
import { NAME_NEEDED_FROM } from "@/lib/gst";
import { count, METHOD_NAME, pct, sizeText } from "@/lib/labels";
import { inr } from "@/lib/money";
import { action, isOwner, lockBusiness, log, mayPayOut, nextNumber, ownerByPin, type Ctx } from "../context";
import { UserError } from "../db";
import * as f from "../inputs";
import { readDelivery } from "./delivery";
import { sha256 } from "../secrets";

const lineInput = z.object({
  productId: f.id,
  /** The size it comes out of. Null only for something made to order. */
  stockItemId: f.id.nullable(),
  /** For a cut size: how many whole sheets it uses. Ignored otherwise. */
  stockQty: f.count.nullable().default(null),
  length: f.dim.nullable().default(null),
  width: f.dim.nullable().default(null),
  qty: f.qty,
  rate: f.paise,
  discount: f.paise.default(0),
});
export const billInput = z.object({
  /** Made once per bill by the screen. Saving again with the same one returns the first bill. */
  requestId: f.id,
  customerId: f.id.nullable(),
  /** For a walk-in who wants a name on the bill, or to fill in a missing address */
  buyer: z.object({ name: f.text(120), phone: f.phone, address: f.text(300) }).partial().default({}),
  /** The state on the bill. Only the customer's own state or the shop's state. */
  placeState: f.state.nullable().default(null),
  lines: z.array(lineInput).min(1, "Add an item first").max(200),
  /** Discounts are no longer given. Anything but 0 comes from an old screen and is refused */
  billDiscount: f.paise.default(0),
  saleType: z.enum(["retail", "wholesale"], "Choose retail or wholesale"),
  /** Null: today */
  billDate: f.day.nullable().default(null),
  gst: f.gst(["item", "percent", "amount", "none"]).default({ mode: "item", value: 0 }),
  delivery: f.delivery.default({ date: null, at: "", driverId: null, vehicle: "" }),
  /** Added after GST, with no GST on them */
  freight: f.paise.default(0),
  other: z.object({ amount: f.paise.default(0), what: f.text(40).default("") }).default({ amount: 0, what: "" }),
  payments: z.array(z.object({ method: f.method, amount: f.amount, note: f.text().default("") })).max(8).default([]),
  /** The part the customer paid straight to one of our suppliers. It counts as paid, and no money came to the shop */
  supplierPaid: z.object({ supplierId: f.id, amount: f.amount, note: f.text().default("") }).nullable().default(null),
  /** "Remarks" on the screen */
  note: f.text(300).default(""),
  copiedFrom: f.id.nullable().default(null),
  heldId: f.id.nullable().default(null),
  /** An owner has seen the warning and saves anyway */
  ownerOk: z.boolean().default(false),
  ownerPin: f.pin.nullable().default(null),
  approvalId: f.id.nullable().default(null),
});
type BillInput = z.output<typeof billInput>;

export type Reason = { kind: "limit" | "discount" | "credit" | "stock"; value: number; text: string };

/** Works out the whole bill from the database's own prices, stock and limits. Saves nothing. */
async function prepare(ctx: Ctx, input: BillInput) {
  const { tx } = ctx;
  const shop = await tx.one("select state_code from businesses where id = $1", [ctx.businessId]);
  const customer = input.customerId ? await tx.maybe("select * from customers where id = $1", [input.customerId]) : null;
  const noun = input.saleType === "wholesale" ? "party" : "customer";
  if (input.customerId && !customer?.active) throw new UserError(`Choose the ${noun} again`);
  if (input.saleType === "wholesale" && !customer) throw new UserError("Choose the party", { code: "customer" });
  if (input.billDiscount || input.lines.some((l) => l.discount)) throw new UserError("Discounts are no longer given. Load this page again");
  const day = input.billDate ?? ctx.today;
  if (day > ctx.today) throw new UserError("The bill date is in the future", { code: "date" });
  // An earlier month may already be reported for GST
  if (day.slice(0, 7) < ctx.today.slice(0, 7) && !isOwner(ctx)) throw new UserError("Only the owner can date a bill in an earlier month", { code: "date" });
  if (day < "2000-01-01") throw new UserError("Check the bill date", { code: "date" });
  const delivery = await readDelivery(ctx, input.delivery);
  if (input.other.amount && !input.other.what) throw new UserError("Write what the other charge is for", { code: "charge" });

  const products = new Map((await tx.many("select * from products where id = any($1)", [input.lines.map((l) => l.productId)])).map((p) => [p.id, p]));
  const stock = new Map((await tx.many("select * from stock_items where product_id = any($1)", [input.lines.map((l) => l.productId)])).map((s) => [s.id, s]));

  const wrong: Record<number, string> = {};
  const lines = input.lines.map((l, i) => {
    const p = products.get(l.productId);
    const s = l.stockItemId ? stock.get(l.stockItemId) : null;
    if (!p?.active || (l.stockItemId && s?.product_id !== p.id)) {
      wrong[i] = "This item is no longer on the list. Remove it";
      return null;
    }
    let problem = "", length: number | null = null, width: number | null = null, stockQty = l.qty, cut = false;
    if (!p.allow_fraction && !Number.isInteger(l.qty)) problem = "Use a whole number";
    if (p.unit === "each") {
      if (!s) problem = "Choose this item again";
    } else {
      length = l.length ?? s?.length ?? null;
      width = l.width ?? s?.width ?? null;
      if (!length || !width) problem = "Enter the size";
      else if (!s) [stockQty, cut] = [0, true];
      else if (s.length !== length || s.width !== width) {
        cut = true;
        stockQty = l.stockQty ?? 0;
        if (!stockQty || !Number.isInteger(stockQty)) problem = `Enter how many full ${p.word}s this is cut from`;
        else if (length * width * l.qty > s.length * s.width * stockQty + 1e-9)
          problem = `${count(stockQty, p.word)} of ${sizeText(s, p.dim_unit)} is not enough for this`;
      }
    }
    const math: LineInput = { unit: p.unit, dimUnit: p.dim_unit, length, width, qty: l.qty, rate: l.rate, listRate: p.rate, discount: l.discount, gstBp: p.gst_bp };
    if (problem) wrong[i] = problem;
    return { p, s, length, width, stockQty, cut, math };
  });
  if (Object.keys(wrong).length) throw new UserError("Fix the lines marked in orange", { lines: wrong });
  const good = lines.filter((l) => l !== null);

  const home = customer?.gstin?.slice(0, 2) ?? customer?.state_code ?? shop.state_code;
  const place = input.placeState ?? home;
  if (place !== home && place !== shop.state_code) throw new UserError("Choose the state again");
  let calc;
  try {
    calc = calcBill({ lines: good.map((l) => l.math), billDiscount: 0, interState: place !== shop.state_code, gst: input.gst, charges: input.freight + input.other.amount });
  } catch {
    throw new UserError("The GST is more than the goods");
  }

  const buyer = {
    name: customer?.name ?? input.buyer.name ?? "", phone: customer?.phone || (input.buyer.phone ?? ""),
    address: customer?.address || (input.buyer.address ?? ""), gstin: customer?.gstin ?? null,
  };
  if (input.gst.mode !== "none" && !buyer.gstin && calc.taxable >= NAME_NEEDED_FROM && (!buyer.name || !buyer.address))
    throw new UserError("For ₹50,000 or more, the bill needs the buyer's name and address", { code: "address" });

  const direct = input.supplierPaid, supplier = direct && (await tx.maybe<{ id: string; name: string }>("select id, name from suppliers where id = $1", [direct.supplierId]));
  if (direct && !supplier) throw new UserError("Choose the supplier again");
  if (direct && direct.amount > calc.total) throw new UserError("What the supplier got is more than the bill");

  // Extra cash is change to give back, so it is not recorded as received
  const pays = input.payments.map((p) => ({ ...p }));
  let over = pays.reduce((a, p) => a + p.amount, 0) + (direct?.amount ?? 0) - calc.total;
  const change = Math.max(0, over);
  for (const p of pays) {
    if (over <= 0) break;
    if (p.method !== "cash") continue;
    const back = Math.min(over, p.amount);
    p.amount -= back;
    over -= back;
  }
  if (over > 0) throw new UserError("The UPI, bank or cheque amount is more than the bill");
  const payments = pays.filter((p) => p.amount > 0);
  const paid = payments.reduce((a, p) => a + p.amount, 0) + (direct?.amount ?? 0);
  const credit = calc.total - paid;
  if (credit > 0 && !customer) throw new UserError(`${inr(credit)} is not paid. Choose a ${noun} to give credit`, { code: "customer" });

  // Everything here needs the owner's OK. An owner gives it by saving again after the warning
  const reasons: Reason[] = [];
  if (customer) {
    const over = overLimit({ name: customer.name, balance: customer.balance, creditLimit: customer.credit_limit }, credit);
    if (over) reasons.push({ kind: "limit", value: over.owes, text: over.text });
  }
  const u = ctx.user;
  if (!isOwner(ctx) && calc.discountBp > u.max_discount_bp)
    reasons.push({ kind: "discount", value: calc.discountBp, text: `The price is ${pct(calc.discountBp)} below normal. ${u.name}'s limit is ${pct(u.max_discount_bp)}.` });
  if (customer && !isOwner(ctx) && u.max_credit_per_bill != null && credit > u.max_credit_per_bill)
    reasons.push({ kind: "credit", value: customer.balance + credit, text: `${inr(credit)} goes on credit. ${u.name}'s limit for one bill is ${inr(u.max_credit_per_bill)}.` });
  const need = new Map<string, number>();
  for (const l of good) if (l.s && l.stockQty) need.set(l.s.id, (need.get(l.s.id) ?? 0) + l.stockQty);
  for (const [sid, n] of need) {
    const l = good.find((x) => x.s?.id === sid)!;
    if (n > l.s!.qty)
      reasons.push({ kind: "stock", value: n - l.s!.qty, text: `Only ${count(Math.max(0, l.s!.qty), l.p.word)} of ${[l.p.name, sizeText(l.s!, l.p.dim_unit)].filter(Boolean).join(", ")} in stock. This bill needs ${n}.` });
  }
  return { customer, buyer, day, delivery, place, interState: place !== shop.state_code, calc, lines: good, payments, direct: direct && { ...direct, name: supplier!.name }, paid, credit, change, reasons };
}

/** The owner said yes to this much. Stock can change on its own. */
const covers = (yes: Reason, r: Reason) => yes.kind === r.kind && (r.kind === "stock" || r.value <= yes.value);

/** What the party last paid and when, by any way of paying. Money given on one day counts together. */
const lastPaid = (ctx: Ctx, customerId: string) => ctx.tx.maybe<{ day: string; amount: number }>(
  `select day, sum(amount)::bigint as amount from (
     select paid_on as day, amount from payments where customer_id = $1 and direction = 'in' and status = 'ok'
     union all select day, amount from adjustments where customer_id = $1 and kind = 'direct' and status = 'ok') p
    group by day order by day desc limit 1`, [customerId]);

/** Changes when anything the owner agreed to changes. Payments may differ, since credit is checked by amount. Delivery and remarks may too. */
const contentHash = (i: BillInput) =>
  sha256(JSON.stringify([i.customerId, i.placeState, i.saleType, i.billDate, i.gst.mode, i.gst.value, i.lines.map((l) => [l.productId, l.stockItemId, l.stockQty, l.length, l.width, l.qty, l.rate]), ...(i.freight || i.other.amount ? [i.freight, i.other.amount] : [])]));

export const saveBill = action({
  input: billInput,
  async run(ctx, input) {
    const { tx, businessId: business_id } = ctx;
    await lockBusiness(ctx);
    const old = await tx.maybe("select id, number, total, paid, credit from bills where request_id = $1", [input.requestId]);
    if (old) return { saved: { ...old, change: 0 } as SavedBill };

    const b = await prepare(ctx, input);
    let approver: { id: string; name: string } | null = null;
    if (b.reasons.length) {
      const texts = b.reasons.map((r) => r.text);
      if (isOwner(ctx)) {
        if (!input.ownerOk) return { needsOk: texts };
      } else if (input.ownerPin) {
        approver = await ownerByPin(ctx, input.ownerPin);
      } else if (input.approvalId) {
        const a = await tx.maybe(
          `select a.*, u.name as owner_name from approvals a join users u on u.id = a.decided_by
            where a.id = $1 and a.status = 'allowed' and a.requested_by = $2`, [input.approvalId, ctx.user.id]);
        const covered = a && a.content_hash === contentHash(input) &&
          b.reasons.every((r) => (a.reasons as Reason[]).some((x) => covers(x, r)));
        if (!covered) return { needsOk: texts };
        approver = { id: a.decided_by, name: a.owner_name };
      } else return { needsOk: texts };
    }

    const { number, fy, seq } = await nextNumber(ctx, "bill", b.day);
    const { calc } = b, last = b.customer && (await lastPaid(ctx, b.customer.id));
    const billId = await tx.insert("bills", {
      business_id, request_id: input.requestId, number, fy, seq, bill_date: b.day, sale_type: input.saleType, gst_mode: input.gst.mode, ...b.delivery, created_by: ctx.user.id,
      approved_by: approver?.id, approved_for: approver ? b.reasons.map((r) => r.text).join(" ") : undefined,
      customer_id: b.customer?.id, customer_name: b.buyer.name, customer_phone: b.buyer.phone, customer_address: b.buyer.address, customer_gstin: b.buyer.gstin,
      place_state: b.place, inter_state: b.interState,
      gross: calc.gross, line_discount: calc.lineDiscount, bill_discount: calc.billDiscount, taxable: calc.taxable,
      cgst: calc.cgst, sgst: calc.sgst, igst: calc.igst, round_off: calc.roundOff, total: calc.total, paid: b.paid, credit: b.credit,
      freight: input.freight, other_charge: input.other.amount, other_charge_for: input.other.amount ? input.other.what : "",
      balance_before: b.customer?.balance, last_paid: last?.amount, last_paid_on: last?.day,
      discount_bp: calc.discountBp, note: input.note, copied_from: input.copiedFrom,
    });
    for (const [i, l] of b.lines.entries()) {
      const r = calc.lines[i];
      await tx.insert("bill_items", {
        business_id, bill_id: billId, line_no: i + 1, product_id: l.p.id, stock_item_id: l.s?.id, stock_qty: l.s ? l.stockQty : 0, cut: l.cut,
        name: l.p.name, hsn: l.p.hsn, unit: l.p.unit, word: l.p.word, uqc: l.p.unit === "sqft" ? "SQF" : l.p.uqc, dim_unit: l.p.dim_unit,
        length: l.length, width: l.width, qty: l.math.qty, rate: l.math.rate, list_rate: l.p.rate, gross: r.gross, discount: r.discount,
        bill_discount: r.billDiscount, taxable: r.taxable, gst_bp: r.gstBp, cgst: r.cgst, sgst: r.sgst, igst: r.igst, cost: l.p.last_cost,
      });
      if (l.s && l.stockQty)
        await tx.insert("stock_movements", { business_id, stock_item_id: l.s.id, delta: -l.stockQty, kind: "sale", bill_id: billId, user_id: ctx.user.id });
    }
    const entry = { business_id, customer_id: b.customer?.id, entry_date: b.day, bill_id: billId, user_id: ctx.user.id };
    if (b.customer && calc.total) await tx.insert("customer_entries", { ...entry, kind: "bill", amount: calc.total });
    for (const [i, p] of b.payments.entries()) {
      const payment_id = await tx.insert("payments", {
        business_id, request_id: input.requestId, line_no: i, direction: "in", customer_id: b.customer?.id, amount: p.amount, method: p.method,
        paid_on: b.day, note: p.note, bill_id: billId, at_sale: true, created_by: ctx.user.id,
      });
      if (b.customer) await tx.insert("customer_entries", { ...entry, kind: "payment_in", amount: -p.amount, payment_id });
    }
    if (b.direct) {
      const { supplierId: supplier_id, amount, note, name } = b.direct;
      const adjustment_id = await tx.insert("adjustments", { business_id, request_id: input.requestId, kind: "direct", customer_id: b.customer?.id, supplier_id, amount, day: b.day, note, bill_id: billId, created_by: ctx.user.id });
      if (b.customer) await tx.insert("customer_entries", { ...entry, kind: "direct", amount: -amount, adjustment_id });
      await tx.insert("supplier_entries", { business_id, supplier_id, entry_date: b.day, kind: "direct", amount: -amount, adjustment_id, user_id: ctx.user.id });
      await log(ctx, "direct", `${b.buyer.name || "A walk-in"} paid ${inr(amount)} of bill ${number} directly to ${name}` + (note ? `. ${note}` : ""), { id: adjustment_id, link: `/bills/${billId}` });
    }
    if (b.customer && !b.customer.address && b.buyer.address) await tx.many("update customers set address = $2 where id = $1", [b.customer.id, b.buyer.address]);
    if (input.approvalId) await tx.many("update approvals set status = 'used', bill_id = $2 where id = $1 and status = 'allowed'", [input.approvalId, billId]);
    if (input.heldId) await tx.many("delete from held_bills where id = $1", [input.heldId]);
    await log(ctx, "bill", `Bill ${number} for ${b.buyer.name || "a walk-in"}, ${inr(calc.total)}` + (b.day === ctx.today ? "" : `, dated ${fullDay(b.day)}`) +
      (b.credit ? `, ${inr(b.credit)} on credit` : "") + (calc.discountBp ? `, ${pct(calc.discountBp)} below the normal price` : "") + (input.gst.mode === "none" ? ", no GST" : "") + (input.freight ? `, freight ${inr(input.freight)}` : "") + (input.other.amount ? `, ${input.other.what} ${inr(input.other.amount)}` : ""),
      { id: billId, link: `/bills/${billId}`, approvedBy: approver?.name, detail: b.reasons.length ? b.reasons : undefined });
    return { saved: { id: billId, number, total: calc.total, paid: b.paid, credit: b.credit, change: b.change } as SavedBill };
  },
});
export type SavedBill = { id: string; number: string; total: number; paid: number; credit: number; change: number };

const draft = z.object({ label: f.text(120), total: f.paise, draft: z.record(z.string(), z.unknown()), heldId: f.id.nullable().default(null) });
async function hold(ctx: Ctx, d: z.output<typeof draft>): Promise<string> {
  const row = { label: d.label || "Walk-in", total: d.total, draft: JSON.stringify(d.draft) };
  if (row.draft.length > 200_000) throw new UserError("This bill is too long to hold");
  if (d.heldId) {
    const r = await ctx.tx.maybe("update held_bills set label = $2, total = $3, draft = $4 where id = $1 returning id", [d.heldId, row.label, row.total, row.draft]);
    if (r) return r.id;
  }
  return ctx.tx.insert("held_bills", { business_id: ctx.businessId, user_id: ctx.user.id, ...row });
}
export const holdBill = action({ input: draft, run: async (ctx, d) => ({ id: await hold(ctx, d) }) });
export const dropHeld = action({
  input: z.object({ id: f.id }),
  async run(ctx, { id }) {
    await ctx.tx.many("update approvals set status = 'refused' where held_id = $1 and status = 'waiting'", [id]);
    await ctx.tx.many("delete from held_bills where id = $1", [id]);
  },
});

/** Holds the bill and puts a request on the owner's Today page. */
export const askOwner = action({
  input: z.object({ bill: billInput, held: draft }),
  async run(ctx, { bill, held }) {
    await lockBusiness(ctx);
    const b = await prepare(ctx, bill);
    if (!b.reasons.length) throw new UserError("This bill no longer needs the owner's OK. Press Save again");
    const heldId = await hold(ctx, held);
    await ctx.tx.many("update approvals set status = 'refused' where held_id = $1 and status in ('waiting', 'allowed')", [heldId]);
    const who = b.buyer.name || "a walk-in", first = b.reasons[0].kind;
    const headline = first === "limit" ? `${ctx.user.name} asks to bill ${who} over the credit limit`
      : first === "discount" ? `${ctx.user.name} wants to sell to ${who} ${pct(b.calc.discountBp)} below the normal price`
      : first === "credit" ? `${ctx.user.name} wants to give ${who} ${inr(b.credit)} credit`
      : `${ctx.user.name} wants to sell more than the stock shows`;
    const id = await ctx.tx.insert("approvals", {
      business_id: ctx.businessId, held_id: heldId, requested_by: ctx.user.id, content_hash: contentHash(bill), reasons: JSON.stringify(b.reasons), headline,
      customer_id: b.customer?.id, total: b.calc.total,
      facts: `Bill of ${inr(b.calc.total)}. ${b.reasons.map((r) => r.text).join(" ")}`,
    });
    return { id, heldId, headline };
  },
});
export const decideApproval = action({
  input: z.object({ id: f.id, allow: z.boolean() }),
  owner: true,
  async run(ctx, { id, allow }) {
    const a = await ctx.tx.maybe("update approvals set status = $2, decided_by = $3, decided_at = now() where id = $1 and status = 'waiting' returning headline",
      [id, allow ? "allowed" : "refused", ctx.user.id]);
    if (!a) throw new UserError("This request was already answered or taken back");
    await log(ctx, "approval", `${allow ? "Allowed" : "Said no"}: ${a.headline}`, { id });
  },
});

export const cancelBill = action({
  input: z.object({ id: f.id, reason: f.reason, money: z.enum(["undo", "keep"]), ownerPin: f.pin.nullable().default(null) }),
  async run(ctx, input) {
    const { tx, businessId: business_id } = ctx;
    await lockBusiness(ctx);
    const b = await tx.maybe("select * from bills where id = $1", [input.id]);
    if (!b) throw new UserError("Bill not found");
    if (b.status === "cancelled") throw new UserError("This bill is already cancelled");
    if (await tx.maybe("select 1 as x from credit_notes where bill_id = $1", [b.id])) throw new UserError("Items were returned on this bill. Return the rest instead of cancelling");
    if (b.bill_date.slice(0, 7) !== ctx.today.slice(0, 7))
      throw new UserError("This bill is from an earlier month, so its tax may already be reported. Use Return items instead", { code: "month" });
    let approver: { name: string } | null = null;
    if (!isOwner(ctx) && (b.created_by !== ctx.user.id || b.bill_date !== ctx.today)) {
      if (!input.ownerPin) throw new UserError("Only the owner can cancel this bill", { code: "pin" });
      approver = await ownerByPin(ctx, input.ownerPin);
    }
    if (input.money === "keep" && !b.customer_id) throw new UserError("Give the money back, a walk-in has no account to keep it on");

    await tx.many("update bills set status = 'cancelled', cancelled_at = now(), cancelled_by = $2, cancel_reason = $3 where id = $1", [b.id, ctx.user.id, input.reason]);
    for (const l of await tx.many("select stock_item_id, sum(stock_qty) as n from bill_items where bill_id = $1 and stock_qty > 0 group by 1", [b.id]))
      await tx.insert("stock_movements", { business_id, stock_item_id: l.stock_item_id, delta: l.n, kind: "sale_cancel", bill_id: b.id, reason: input.reason, user_id: ctx.user.id });
    const entry = { business_id, customer_id: b.customer_id, entry_date: ctx.today, bill_id: b.id, user_id: ctx.user.id };
    if (b.customer_id && b.total) await tx.insert("customer_entries", { ...entry, kind: "bill_cancel", amount: -b.total });
    if (input.money === "undo")
      for (const p of await tx.many("select id, amount from payments where bill_id = $1 and at_sale and status = 'ok'", [b.id])) {
        await tx.many("update payments set status = 'cancelled', cancelled_on = $2, cancelled_by = $3, cancel_reason = $4 where id = $1", [p.id, ctx.today, ctx.user.id, `Bill cancelled: ${input.reason}`]);
        if (b.customer_id) await tx.insert("customer_entries", { ...entry, kind: "payment_cancel", amount: p.amount, payment_id: p.id });
      }
    if (input.money === "undo")
      for (const a of await tx.many("select id, supplier_id, amount from adjustments where bill_id = $1 and status = 'ok'", [b.id])) {
        await tx.many("update adjustments set status = 'cancelled', cancelled_on = $2, cancelled_by = $3, cancel_reason = $4 where id = $1", [a.id, ctx.today, ctx.user.id, `Bill cancelled: ${input.reason}`]);
        if (b.customer_id) await tx.insert("customer_entries", { ...entry, kind: "adjustment_cancel", amount: a.amount, adjustment_id: a.id });
        await tx.insert("supplier_entries", { business_id, supplier_id: a.supplier_id, entry_date: ctx.today, kind: "adjustment_cancel", amount: a.amount, adjustment_id: a.id, user_id: ctx.user.id });
      }
    await log(ctx, "bill_cancel", `Cancelled bill ${b.number}, ${inr(b.total)}: ${input.reason}`, { id: b.id, link: `/bills/${b.id}`, approvedBy: approver?.name });
  },
});

export const returnItems = action({
  input: z.object({
    requestId: f.id, billId: f.id, items: z.array(z.object({ billItemId: f.id, qty: f.qty })).min(1, "Choose what came back").max(200),
    restock: z.boolean(), settle: z.enum(["balance", "refund"]), method: f.method.default("cash"), reason: f.text().default(""),
    ownerPin: f.pin.nullable().default(null),
  }),
  async run(ctx, input) {
    const { tx, businessId: business_id } = ctx;
    await lockBusiness(ctx);
    const old = await tx.maybe("select id, number, total from credit_notes where request_id = $1", [input.requestId]);
    if (old) return old as { id: string; number: string; total: number };
    const b = await tx.maybe("select * from bills where id = $1", [input.billId]);
    if (!b) throw new UserError("Bill not found");
    if (b.status !== "ok") throw new UserError("This bill is cancelled");
    if (input.settle === "balance" && !b.customer_id) throw new UserError("Give the money back, a walk-in has no account");
    let approver: { id: string; name: string } | null = null;
    if (input.settle === "refund" && !mayPayOut(ctx)) {
      if (!input.ownerPin) throw new UserError("Giving money back needs the owner's PIN", { code: "pin" });
      approver = await ownerByPin(ctx, input.ownerPin);
    }

    const sold = await tx.many(
      `select i.*, coalesce((select sum(r.qty) from credit_note_items r where r.bill_item_id = i.id), 0) as back
         from bill_items i where i.bill_id = $1 order by line_no`, [b.id]);
    const wrong: Record<number, string> = {};
    const want = new Map<string, number>();
    input.items.forEach((it, i) => {
      const s = sold.find((x) => x.id === it.billItemId);
      if (!s || want.has(it.billItemId)) wrong[i] = "Choose this item again";
      else if (s.unit === "sqft" && !Number.isInteger(it.qty)) wrong[i] = "Use a whole number";
      else if (it.qty > s.qty - s.back + 1e-9) wrong[i] = `Only ${count(s.qty - s.back, s.word)} can come back`;
      want.set(it.billItemId, it.qty);
    });
    if (Object.keys(wrong).length) throw new UserError(Object.values(wrong)[0], { lines: wrong });

    const items = sold.filter((s) => want.has(s.id)).map((s) => {
      const q = want.get(s.id)!, share = (a: number) => returnShare(a, s.qty, s.back, q);
      return { s, qty: q, taxable: share(s.taxable), cgst: share(s.cgst), sgst: share(s.sgst), igst: share(s.igst) };
    });
    const add = (k: "taxable" | "cgst" | "sgst" | "igst") => items.reduce((a, x) => a + x[k], 0);
    const t = { taxable: add("taxable"), cgst: add("cgst"), sgst: add("sgst"), igst: add("igst") };
    const exact = t.taxable + t.cgst + t.sgst + t.igst;
    // The last return takes whatever is left of the goods, so returns never add up to more or less than them. Freight and other charges stay paid
    const goods = goodsOf({ total: b.total, charges: b.freight + b.other_charge, taxable: b.taxable, cgst: b.cgst, sgst: b.sgst, igst: b.igst });
    const { given } = await tx.one("select coalesce(sum(total), 0) as given from credit_notes where bill_id = $1", [b.id]);
    const all = sold.every((s) => Math.abs(s.qty - s.back - (want.get(s.id) ?? 0)) < 1e-9);
    const total = all ? goods - given : Math.min(toRupee(exact), goods - given);

    const { number, fy, seq } = await nextNumber(ctx, "credit_note");
    const id = await tx.insert("credit_notes", {
      business_id, request_id: input.requestId, number, fy, seq, note_date: ctx.today, bill_id: b.id, customer_id: b.customer_id, reason: input.reason,
      settle: input.settle, ...t, round_off: total - exact, total, created_by: ctx.user.id, approved_by: approver?.id,
    });
    for (const x of items) {
      // A cut piece is not a full sheet any more, so it does not go back on the shelf count
      const restock = input.restock && !!x.s.stock_item_id && !x.s.cut;
      await tx.insert("credit_note_items", { business_id, credit_note_id: id, bill_item_id: x.s.id, qty: x.qty, restock, taxable: x.taxable, cgst: x.cgst, sgst: x.sgst, igst: x.igst });
      if (restock) await tx.insert("stock_movements", { business_id, stock_item_id: x.s.stock_item_id, delta: x.qty, kind: "return", bill_id: b.id, credit_note_id: id, user_id: ctx.user.id });
    }
    const entry = { business_id, customer_id: b.customer_id, entry_date: ctx.today, bill_id: b.id, credit_note_id: id, user_id: ctx.user.id };
    if (b.customer_id && total) await tx.insert("customer_entries", { ...entry, kind: "credit_note", amount: -total });
    if (input.settle === "refund" && total) {
      const payment_id = await tx.insert("payments", {
        business_id, request_id: input.requestId, direction: "out", customer_id: b.customer_id, amount: total, method: input.method, paid_on: ctx.today,
        note: `Return ${number}`, bill_id: b.id, credit_note_id: id, created_by: ctx.user.id,
      });
      if (b.customer_id) await tx.insert("customer_entries", { ...entry, bill_id: null, kind: "payment_out", amount: total, payment_id });
    }
    await log(ctx, "return", `Sale return ${number} on bill ${b.number}, ${inr(total)}, ` +
      (input.settle === "refund" ? `money given back by ${METHOD_NAME[input.method]}` : "taken off what they owe") + (input.restock ? "" : ". Damaged, not put back in stock"),
      { id, link: `/returns/${id}`, approvedBy: approver?.name });
    return { id, number, total };
  },
});
