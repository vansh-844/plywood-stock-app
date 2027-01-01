import "server-only";
import { z } from "zod";
import { fullDay } from "@/lib/dates";
import { inr } from "@/lib/money";
import { action, lockBusiness, log, mayPayOut, type Ctx } from "../context";
import { UserError } from "../db";
import * as f from "../inputs";

/** Balances that change without money passing through the shop. Nothing here counts as cash, a sale or a payment. */

function checkDay(ctx: Ctx, day: string) {
  if (day > ctx.today) throw new UserError("The date is in the future");
  if (day < "2000-01-01") throw new UserError("Check the date");
}
const before = (ctx: Ctx, requestId: string) => ctx.tx.maybe<{ id: string }>("select id from adjustments where request_id = $1", [requestId]);
const party = (ctx: Ctx, id: string) => ctx.tx.maybe<{ name: string; balance: number }>("select name, balance from customers where id = $1 and active", [id]);
const supplier = (ctx: Ctx, id: string) => ctx.tx.maybe<{ name: string; balance: number }>("select name, balance from suppliers where id = $1", [id]);
const dated = (ctx: Ctx, day: string) => (day === ctx.today ? "" : `, dated ${fullDay(day)}`);

/** A party paid one of our suppliers for us. The party owes us less, and we owe the supplier less. */
export const saveDirect = action({
  input: z.object({ requestId: f.id, customerId: f.id, supplierId: f.id, amount: f.amount, day: f.day, note: f.text().default("") }),
  async run(ctx, i) {
    const { tx, businessId: business_id } = ctx;
    if (!mayPayOut(ctx)) throw new UserError("Only the owner can enter this");
    await lockBusiness(ctx);
    const old = await before(ctx, i.requestId);
    if (old) return old;
    checkDay(ctx, i.day);
    const c = await party(ctx, i.customerId), s = await supplier(ctx, i.supplierId);
    if (!c) throw new UserError("Choose the party again");
    if (!s) throw new UserError("Choose the supplier again");
    const id = await tx.insert("adjustments", {
      business_id, request_id: i.requestId, kind: "direct", customer_id: i.customerId, supplier_id: i.supplierId, amount: i.amount, day: i.day, note: i.note, created_by: ctx.user.id,
    });
    const entry = { business_id, entry_date: i.day, kind: "direct", amount: -i.amount, adjustment_id: id, user_id: ctx.user.id };
    await tx.insert("customer_entries", { ...entry, customer_id: i.customerId });
    await tx.insert("supplier_entries", { ...entry, supplier_id: i.supplierId });
    await log(ctx, "direct", `${c.name} paid ${inr(i.amount)} directly to ${s.name}${dated(ctx, i.day)}` + (i.note ? `. ${i.note}` : ""), { id, link: `/customers/${i.customerId}` });
    return { id };
  },
});

/** One balance goes up or down, with a reason. */
export const changeBalance = action({
  owner: true,
  input: z.object({ requestId: f.id, customerId: f.id.nullable().default(null), supplierId: f.id.nullable().default(null), /** Below 0 lowers what is owed */ amount: f.change, day: f.day, reason: f.reason }),
  async run(ctx, i) {
    const { tx, businessId: business_id } = ctx;
    await lockBusiness(ctx);
    const old = await before(ctx, i.requestId);
    if (old) return old;
    checkDay(ctx, i.day);
    if (!i.customerId === !i.supplierId) throw new UserError("Choose the name again");
    const who = i.customerId ? await party(ctx, i.customerId) : await supplier(ctx, i.supplierId!);
    if (!who) throw new UserError("Choose the name again");
    const id = await tx.insert("adjustments", {
      business_id, request_id: i.requestId, kind: "change", customer_id: i.customerId, supplier_id: i.supplierId, amount: i.amount, day: i.day, note: i.reason, created_by: ctx.user.id,
    });
    const entry = { business_id, entry_date: i.day, kind: "change", amount: i.amount, adjustment_id: id, user_id: ctx.user.id };
    if (i.customerId) await tx.insert("customer_entries", { ...entry, customer_id: i.customerId });
    else await tx.insert("supplier_entries", { ...entry, supplier_id: i.supplierId });
    await log(ctx, "balance", `${i.customerId ? `What ${who.name} owes` : `What the shop owes ${who.name}`} went ${i.amount > 0 ? "up" : "down"} by ${inr(Math.abs(i.amount))} without money${dated(ctx, i.day)}: ${i.reason}`,
      { id, link: i.customerId ? `/customers/${i.customerId}` : `/suppliers/${i.supplierId}` });
    return { id };
  },
});

/** Takes back either of the two. It stays in the history, marked as cancelled. */
export const cancelAdjustment = action({
  owner: true,
  input: z.object({ id: f.id, reason: f.reason }),
  async run(ctx, { id, reason }) {
    const { tx, businessId: business_id } = ctx;
    await lockBusiness(ctx);
    const a = await tx.maybe("select a.*, c.name as customer, s.name as supplier from adjustments a left join customers c on c.id = a.customer_id left join suppliers s on s.id = a.supplier_id where a.id = $1", [id]);
    if (!a) throw new UserError("Entry not found");
    if (a.kind === "direct" && !a.customer_id) throw new UserError("This was paid by a walk-in with their bill. Cancel the bill instead");
    if (a.status === "cancelled") throw new UserError("This is already cancelled");
    await tx.many("update adjustments set status = 'cancelled', cancelled_on = $2, cancelled_by = $3, cancel_reason = $4 where id = $1", [id, ctx.today, ctx.user.id, reason]);
    const entry = { business_id, entry_date: ctx.today, kind: "adjustment_cancel", amount: a.kind === "direct" ? a.amount : -a.amount, adjustment_id: id, user_id: ctx.user.id };
    if (a.customer_id) await tx.insert("customer_entries", { ...entry, customer_id: a.customer_id });
    if (a.supplier_id) await tx.insert("supplier_entries", { ...entry, supplier_id: a.supplier_id });
    await log(ctx, "adjustment_cancel", (a.kind === "direct" ? `Cancelled ${inr(a.amount)} paid by ${a.customer} directly to ${a.supplier}` : `Cancelled a balance change of ${inr(Math.abs(a.amount))} for ${a.customer ?? a.supplier}`) + `: ${reason}`,
      { id, link: a.customer_id ? `/customers/${a.customer_id}` : `/suppliers/${a.supplier_id}` });
  },
});
