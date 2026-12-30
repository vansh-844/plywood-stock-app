import "server-only";
import { z } from "zod";
import { METHOD_NAME } from "@/lib/labels";
import { inr } from "@/lib/money";
import { action, isOwner, lockBusiness, log, mayPayOut, nextNumber } from "../context";
import { UserError } from "../db";
import * as f from "../inputs";

const payLine = z.object({
  customerId: f.id.nullable().default(null),
  supplierId: f.id.nullable().default(null),
  amount: f.amount,
  method: f.method,
  paidOn: f.day,
  note: f.text().default(""),
  /** Clears this bill first. Null clears the oldest dues first. */
  billId: f.id.nullable().default(null),
});

/** One payment or many. All lines save together, or none do and the wrong lines are named. */
export const savePayments = action({
  input: z.object({ requestId: f.id, direction: z.enum(["in", "out"]), lines: z.array(payLine).min(1, "Nothing to save yet").max(200) }),
  async run(ctx, input) {
    const { tx, businessId: business_id } = ctx;
    if (input.direction === "out" && !mayPayOut(ctx)) throw new UserError("Only the owner can enter money paid out");
    await lockBusiness(ctx);
    const old = await tx.many("select id, number from payments where request_id = $1 order by line_no", [input.requestId]);
    if (old.length) return { payments: old as { id: string; number: string }[] };

    const ids = (k: "customerId" | "supplierId" | "billId") => input.lines.map((l) => l[k]).filter(Boolean);
    const customers = new Map((await tx.many("select id, name from customers where id = any($1) and active", [ids("customerId")])).map((c) => [c.id, c.name]));
    const suppliers = new Map((await tx.many("select id, name from suppliers where id = any($1)", [ids("supplierId")])).map((c) => [c.id, c.name]));
    const bills = new Map((await tx.many("select id, customer_id from bills where id = any($1) and status = 'ok'", [ids("billId")])).map((b) => [b.id, b.customer_id]));
    const wrong: Record<number, string> = {};
    input.lines.forEach((l, i) => {
      if (!l.customerId === !l.supplierId) wrong[i] = "Choose the name from the list";
      else if (l.customerId ? !customers.has(l.customerId) : !suppliers.has(l.supplierId!)) wrong[i] = "Choose the name again";
      else if (l.supplierId && input.direction === "in") wrong[i] = "Money from a supplier is entered with a purchase return";
      else if (l.paidOn > ctx.today) wrong[i] = "The date is in the future";
      else if (l.paidOn < "2000-01-01") wrong[i] = "Check the date";
      else if (l.billId && (input.direction === "out" || bills.get(l.billId) !== l.customerId)) wrong[i] = "Choose the bill again";
    });
    if (Object.keys(wrong).length) throw new UserError("Nothing is saved yet. Fix the lines marked in orange", { lines: wrong });

    const payments: { id: string; number: string }[] = [];
    const isIn = input.direction === "in";
    for (const [i, l] of input.lines.entries()) {
      const { number } = await nextNumber(ctx, isIn ? "receipt" : "voucher");
      const id = await tx.insert("payments", {
        business_id, request_id: input.requestId, line_no: i, number, direction: input.direction, customer_id: l.customerId, supplier_id: l.supplierId,
        amount: l.amount, method: l.method, paid_on: l.paidOn, note: l.note, bill_id: l.billId, created_by: ctx.user.id,
      });
      if (l.customerId)
        await tx.insert("customer_entries", {
          business_id, customer_id: l.customerId, entry_date: l.paidOn, kind: isIn ? "payment_in" : "payment_out", amount: isIn ? -l.amount : l.amount,
          bill_id: l.billId, payment_id: id, user_id: ctx.user.id,
        });
      else await tx.insert("supplier_entries", { business_id, supplier_id: l.supplierId, entry_date: l.paidOn, kind: "payment_out", amount: -l.amount, payment_id: id, user_id: ctx.user.id });
      const who = customers.get(l.customerId!) ?? suppliers.get(l.supplierId!);
      await log(ctx, isIn ? "payment_in" : "payment_out", `${isIn ? "Received" : "Paid"} ${inr(l.amount)} ${isIn ? "from" : "to"} ${who} by ${METHOD_NAME[l.method]}` + (l.note ? `. ${l.note}` : ""),
        { id, link: l.customerId ? `/customers/${l.customerId}` : `/suppliers/${l.supplierId}` });
      payments.push({ id, number });
    }
    return { payments };
  },
});

/** For a bounced cheque or a mistake. The payment stays on the list, marked as cancelled. */
export const cancelPayment = action({
  input: z.object({ id: f.id, reason: f.reason }),
  async run(ctx, { id, reason }) {
    const { tx, businessId: business_id } = ctx;
    await lockBusiness(ctx);
    const p = await tx.maybe(
      `select p.*, coalesce(c.name, s.name) as who from payments p left join customers c on c.id = p.customer_id left join suppliers s on s.id = p.supplier_id where p.id = $1`, [id]);
    if (!p) throw new UserError("Payment not found");
    if (p.status === "cancelled") throw new UserError("This payment is already cancelled");
    if (!isOwner(ctx) && (p.direction === "out" || p.created_by !== ctx.user.id || p.paid_on !== ctx.today))
      throw new UserError("Only the owner can cancel this payment");
    if (!p.customer_id && !p.supplier_id) throw new UserError("This was paid by a walk-in, so there is no account to put it back on. Cancel the bill instead");
    await tx.many("update payments set status = 'cancelled', cancelled_on = $2, cancelled_by = $3, cancel_reason = $4 where id = $1", [id, ctx.today, ctx.user.id, reason]);
    if (p.customer_id)
      await tx.insert("customer_entries", {
        business_id, customer_id: p.customer_id, entry_date: ctx.today, kind: "payment_cancel", amount: p.direction === "in" ? p.amount : -p.amount,
        bill_id: p.credit_note_id ? null : p.bill_id, payment_id: id, user_id: ctx.user.id,
      });
    // A payment from before the shop kept what it owes suppliers never changed the balance, so cancelling it does not either
    else if (await tx.maybe("select 1 as x from supplier_entries where payment_id = $1", [id]))
      await tx.insert("supplier_entries", {
        business_id, supplier_id: p.supplier_id, entry_date: ctx.today, kind: "payment_cancel", amount: p.direction === "out" ? p.amount : -p.amount,
        purchase_return_id: p.purchase_return_id, payment_id: id, user_id: ctx.user.id,
      });
    await log(ctx, "payment_cancel", `Cancelled ${p.number ? `payment ${p.number}` : "a payment"} of ${inr(p.amount)} ${p.direction === "in" ? "from" : "to"} ${p.who}: ${reason}`,
      { id, link: p.customer_id ? `/customers/${p.customer_id}` : `/suppliers/${p.supplier_id}` });
  },
});

export const closeDay = action({
  owner: true,
  input: z.object({ day: f.day, openingCash: f.paise, counted: f.paise, leftInDrawer: f.paise, note: f.text(300).default("") }),
  async run(ctx, i) {
    await lockBusiness(ctx);
    if (i.day > ctx.today) throw new UserError("That day has not come yet");
    if (i.leftInDrawer > i.counted) throw new UserError("You cannot leave more in the drawer than you counted");
    if (await ctx.tx.maybe("select 1 as x from day_closings where day = $1", [i.day])) throw new UserError("This day is already closed");
    const expected = i.openingCash + (await cashMoved(ctx.tx, i.day));
    await ctx.tx.insert("day_closings", {
      business_id: ctx.businessId, day: i.day, opening_cash: i.openingCash, expected, counted: i.counted, left_in_drawer: i.leftInDrawer, note: i.note, closed_by: ctx.user.id,
    });
    const diff = i.counted - expected;
    await log(ctx, "day_close", `Closed ${i.day}. Counted ${inr(i.counted)}, ` + (diff === 0 ? "exact" : `${inr(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than expected`), { link: `/today?day=${i.day}` });
    return { expected, difference: diff };
  },
});

/** Cash in less cash out on one day. A cancelled payment counts on its day and is taken back on the day it was cancelled. */
export async function cashMoved(tx: import("../db").Tx, day: string): Promise<number> {
  const r = await tx.one(
    `select coalesce(sum(case when direction = 'in' then amount else -amount end * ((paid_on = $1)::int - coalesce((cancelled_on = $1)::int, 0))), 0)::bigint as n
       from payments where method = 'cash' and (paid_on = $1 or cancelled_on = $1)`, [day]);
  return r.n;
}
