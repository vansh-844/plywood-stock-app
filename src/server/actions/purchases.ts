import "server-only";
import { z } from "zod";
import { calcPurchase, returnShare, toRupee, type Gst } from "@/lib/bill-math";
import { fullDay } from "@/lib/dates";
import { count, METHOD_NAME, sizeText } from "@/lib/labels";
import { inr } from "@/lib/money";
import { action, isOwner, lockBusiness, log, nextNumber, type Ctx } from "../context";
import { UserError } from "../db";
import * as f from "../inputs";

const gst = f.gst(["percent", "amount", "none"]);
/** The totals of a purchase from its rates. The same rules as on the screen. */
function totals(lines: { qty: number; cost: number | null }[], g: Gst) {
  try {
    return calcPurchase(lines, g);
  } catch {
    throw new UserError("The GST is more than the goods");
  }
}
const columns = (t: ReturnType<typeof calcPurchase>, g: Gst) => ({ gst_mode: g.mode, gst_bp: t.gstBp, taxable: t.taxable, gst: t.gst, round_off: t.roundOff, total: t.total });

/** Goods that came in. Stock goes up, and so does what the shop owes the supplier. A worker leaves the rates to the owner. */
export const savePurchase = action({
  input: z.object({
    requestId: f.id, supplierId: f.id, supplierBillNo: f.text(40).default(""), receivedOn: f.day, note: f.text(300).default(""), gst: gst.default({ mode: "none", value: 0 }),
    items: z.array(z.object({ stockItemId: f.id, qty: f.qty, cost: f.paise.nullable().default(null) })).min(1, "Add what came in").max(200),
    /** The same supplier bill was entered before, and the person says it is right */
    again: z.boolean().default(false),
  }),
  async run(ctx, i) {
    const { tx, businessId: business_id } = ctx;
    await lockBusiness(ctx);
    const old = await tx.maybe("select id, number from purchases where request_id = $1", [i.requestId]);
    if (old) return old as { id: string; number: string };
    if (i.receivedOn > ctx.today) throw new UserError("The date is in the future");
    if (i.receivedOn < "2000-01-01") throw new UserError("Check the date");
    if (!isOwner(ctx) && (i.gst.mode !== "none" || i.items.some((x) => x.cost != null))) throw new UserError("Only the owner enters rates and GST");
    const s = await tx.maybe("select name from suppliers where id = $1", [i.supplierId]);
    if (!s) throw new UserError("Choose the supplier");
    if (i.supplierBillNo && !i.again && (await tx.maybe("select 1 as x from purchases where supplier_id = $1 and lower(supplier_bill_no) = lower($2) and status = 'ok'", [i.supplierId, i.supplierBillNo])))
      throw new UserError(`Bill ${i.supplierBillNo} from ${s.name} is already entered`, { code: "repeat" });
    const items = new Map((await tx.many("select s.id, s.product_id, p.allow_fraction from stock_items s join products p on p.id = s.product_id where s.id = any($1)", [i.items.map((x) => x.stockItemId)])).map((x) => [x.id, x]));
    const wrong: Record<number, string> = {};
    i.items.forEach((x, n) => {
      const it = items.get(x.stockItemId);
      if (!it) wrong[n] = "Choose this item again";
      else if (!it.allow_fraction && !Number.isInteger(x.qty)) wrong[n] = "Use a whole number";
    });
    if (Object.keys(wrong).length) throw new UserError("Fix the lines marked in orange", { lines: wrong });

    const t = totals(i.items, i.gst), { number, fy, seq } = await nextNumber(ctx, "purchase", i.receivedOn);
    const id = await tx.insert("purchases", {
      business_id, request_id: i.requestId, number, fy, seq, supplier_id: i.supplierId, supplier_bill_no: i.supplierBillNo, received_on: i.receivedOn, note: i.note, ...columns(t, i.gst), created_by: ctx.user.id,
    });
    for (const [n, x] of i.items.entries()) {
      await tx.insert("purchase_items", { business_id, purchase_id: id, line_no: n + 1, stock_item_id: x.stockItemId, qty: x.qty, cost: x.cost });
      await tx.insert("stock_movements", { business_id, stock_item_id: x.stockItemId, delta: x.qty, kind: "goods_in", purchase_id: id, user_id: ctx.user.id });
      if (x.cost != null) await tx.many("update products set last_cost = $2 where id = $1", [items.get(x.stockItemId)!.product_id, x.cost]);
    }
    if (t.total) await tx.insert("supplier_entries", { business_id, supplier_id: i.supplierId, entry_date: i.receivedOn, kind: "purchase", amount: t.total, purchase_id: id, user_id: ctx.user.id });
    // No amount here: workers' own pages never show the log, but its words travel
    await log(ctx, "goods_in", `Purchase ${number} from ${s.name}${i.supplierBillNo ? `, their bill ${i.supplierBillNo}` : ""}, ${count(i.items.length, "item")}` + (i.receivedOn === ctx.today ? "" : `, dated ${fullDay(i.receivedOn)}`), { id, link: `/purchases/${id}` });
    return { id, number };
  },
});

async function openPurchase(ctx: Ctx, id: string) {
  const p = await ctx.tx.maybe("select u.*, s.name as supplier from purchases u join suppliers s on s.id = u.supplier_id where u.id = $1", [id]);
  if (!p) throw new UserError("Purchase not found");
  if (p.status !== "ok") throw new UserError("This purchase is already cancelled");
  return p;
}
const hasReturns = (ctx: Ctx, id: string) => ctx.tx.maybe("select 1 as x from purchase_returns where purchase_id = $1", [id]);

/** Rates and GST, filled in or changed later. What the shop owes the supplier follows. */
export const saveCosts = action({
  owner: true,
  input: z.object({ purchaseId: f.id, costs: z.array(z.object({ itemId: f.id, cost: f.paise.nullable() })).max(200), gst: gst.default({ mode: "none", value: 0 }) }),
  async run(ctx, i) {
    const { tx, businessId: business_id } = ctx;
    await lockBusiness(ctx);
    const p = await openPurchase(ctx, i.purchaseId);
    if (await hasReturns(ctx, p.id)) throw new UserError("Goods were sent back from this purchase, so its rates stay as they are");
    for (const c of i.costs) {
      const r = await tx.maybe(
        `update purchase_items x set cost = $3 from stock_items s where x.id = $1 and x.purchase_id = $2 and s.id = x.stock_item_id returning s.product_id`, [c.itemId, p.id, c.cost]);
      if (!r) throw new UserError("Item not found");
      // The product keeps the cost from its latest delivery
      await tx.many(
        `update products set last_cost = (select x.cost from purchase_items x join stock_items s on s.id = x.stock_item_id join purchases u on u.id = x.purchase_id
           where s.product_id = $1 and x.cost is not null and u.status = 'ok' order by u.received_on desc, u.created_at desc, x.line_no desc limit 1) where id = $1`, [r.product_id]);
    }
    // One from before supplier accounts stays out of them
    if (p.total !== null) {
      const t = totals(await tx.many("select qty, cost from purchase_items where purchase_id = $1 order by line_no", [p.id]) as { qty: number; cost: number | null }[], i.gst), row = columns(t, i.gst);
      const keys = Object.keys(row) as (keyof typeof row)[];
      await tx.many(`update purchases set ${keys.map((k, n) => `${k} = $${n + 2}`).join(", ")} where id = $1`, [p.id, ...keys.map((k) => row[k])]);
      if (t.total !== p.total)
        await tx.insert("supplier_entries", { business_id, supplier_id: p.supplier_id, entry_date: p.received_on, kind: p.total ? "purchase_change" : "purchase", amount: t.total - p.total, purchase_id: p.id, user_id: ctx.user.id });
    }
    await log(ctx, "cost", `Entered the rates of purchase ${p.number ?? ""} from ${p.supplier}`, { id: p.id, link: `/purchases/${p.id}` });
  },
});

export const cancelPurchase = action({
  owner: true,
  input: z.object({ id: f.id, reason: f.reason }),
  async run(ctx, { id, reason }) {
    const { tx, businessId: business_id } = ctx;
    await lockBusiness(ctx);
    const p = await openPurchase(ctx, id);
    if (await hasReturns(ctx, id)) throw new UserError("Goods were sent back from this purchase. Return the rest instead of cancelling");
    await tx.many("update purchases set status = 'cancelled', cancelled_at = now(), cancelled_by = $2, cancel_reason = $3 where id = $1", [id, ctx.user.id, reason]);
    for (const x of await tx.many("select stock_item_id, sum(qty) as n from purchase_items where purchase_id = $1 group by 1", [id]))
      await tx.insert("stock_movements", { business_id, stock_item_id: x.stock_item_id, delta: -x.n, kind: "goods_in_cancel", purchase_id: id, reason, user_id: ctx.user.id });
    if (p.total) await tx.insert("supplier_entries", { business_id, supplier_id: p.supplier_id, entry_date: ctx.today, kind: "purchase_cancel", amount: -p.total, purchase_id: id, user_id: ctx.user.id });
    await log(ctx, "goods_in_cancel", `Cancelled purchase ${p.number ?? ""} from ${p.supplier}: ${reason}`, { id, link: `/purchases/${id}` });
  },
});

/** Goods sent back to a supplier. Owner only, since it shows what they cost. */
export const returnPurchase = action({
  owner: true,
  input: z.object({
    requestId: f.id, purchaseId: f.id, items: z.array(z.object({ itemId: f.id, qty: f.qty })).min(1, "Choose what goes back").max(200),
    settle: z.enum(["balance", "refund"]), method: f.method.default("cash"), reason: f.text().default(""),
  }),
  async run(ctx, i) {
    const { tx, businessId: business_id } = ctx;
    await lockBusiness(ctx);
    const old = await tx.maybe("select id, number, total from purchase_returns where request_id = $1", [i.requestId]);
    if (old) return old as { id: string; number: string; total: number };
    const p = await openPurchase(ctx, i.purchaseId);
    const bought = await tx.many(
      `select x.id, x.qty, x.cost, x.stock_item_id, s.qty as here, s.length, s.width, d.name, d.dim_unit, d.word, d.allow_fraction,
         coalesce((select sum(r.qty) from purchase_return_items r where r.purchase_item_id = x.id), 0) as back
         from purchase_items x join stock_items s on s.id = x.stock_item_id join products d on d.id = s.product_id where x.purchase_id = $1 order by x.line_no`, [p.id]);
    const wrong: Record<number, string> = {}, want = new Map<string, number>(), leaves = new Map<string, number>();
    i.items.forEach((it, n) => {
      const b = bought.find((x) => x.id === it.itemId);
      if (!b || want.has(it.itemId)) return void (wrong[n] = "Choose this item again");
      const out = (leaves.get(b.stock_item_id) ?? 0) + it.qty, name = [b.name, sizeText(b as never, b.dim_unit)].filter(Boolean).join(", ");
      if (!b.allow_fraction && !Number.isInteger(it.qty)) wrong[n] = "Use a whole number";
      else if (it.qty > b.qty - b.back + 1e-9) wrong[n] = `Only ${count(b.qty - b.back, b.word)} can go back`;
      else if (b.cost === null) wrong[n] = `Enter the rate of ${name} on the purchase first`;
      else if (out > b.here + 1e-9) wrong[n] = `Only ${count(Math.max(0, b.here), b.word)} of ${name} in stock`;
      want.set(it.itemId, it.qty);
      leaves.set(b.stock_item_id, out);
    });
    if (Object.keys(wrong).length) throw new UserError(Object.values(wrong)[0], { lines: wrong });

    // Worked out again from the rates, so goods from before supplier accounts can go back too
    const all = totals(bought as never, { mode: p.gst_mode, value: p.gst_mode === "amount" ? p.gst : p.gst_bp });
    const items = bought.flatMap((b, n) => {
      const q = want.get(b.id);
      return q ? [{ b, qty: q, taxable: returnShare(all.lines[n].taxable, b.qty, b.back, q), gst: returnShare(all.lines[n].gst, b.qty, b.back, q) }] : [];
    });
    const taxable = items.reduce((a, x) => a + x.taxable, 0), tax = items.reduce((a, x) => a + x.gst, 0);
    const { given } = await tx.one("select coalesce(sum(total), 0)::bigint as given from purchase_returns where purchase_id = $1", [p.id]);
    const last = bought.every((b) => Math.abs(b.qty - b.back - (want.get(b.id) ?? 0)) < 1e-9);
    const total = last ? all.total - given : Math.min(toRupee(taxable + tax), all.total - given);

    const { number, fy, seq } = await nextNumber(ctx, "purchase_return");
    const id = await tx.insert("purchase_returns", {
      business_id, request_id: i.requestId, number, fy, seq, return_date: ctx.today, purchase_id: p.id, supplier_id: p.supplier_id, reason: i.reason, settle: i.settle,
      taxable, gst: tax, round_off: total - taxable - tax, total, created_by: ctx.user.id,
    });
    for (const x of items) {
      await tx.insert("purchase_return_items", { business_id, purchase_return_id: id, purchase_item_id: x.b.id, qty: x.qty, taxable: x.taxable, gst: x.gst });
      await tx.insert("stock_movements", { business_id, stock_item_id: x.b.stock_item_id, delta: -x.qty, kind: "purchase_return", purchase_id: p.id, purchase_return_id: id, reason: i.reason, user_id: ctx.user.id });
    }
    if (total) {
      const entry = { business_id, supplier_id: p.supplier_id, entry_date: ctx.today, purchase_return_id: id, user_id: ctx.user.id };
      await tx.insert("supplier_entries", { ...entry, kind: "purchase_return", amount: -total, purchase_id: p.id });
      if (i.settle === "refund") {
        const payment_id = await tx.insert("payments", {
          business_id, request_id: i.requestId, direction: "in", supplier_id: p.supplier_id, amount: total, method: i.method, paid_on: ctx.today, note: `Purchase return ${number}`, purchase_return_id: id, created_by: ctx.user.id,
        });
        await tx.insert("supplier_entries", { ...entry, kind: "payment_in", amount: total, payment_id });
      }
    }
    await log(ctx, "purchase_return", `Purchase return ${number} to ${p.supplier}, ${inr(total)}, ` + (i.settle === "refund" ? `money received by ${METHOD_NAME[i.method]}` : "taken off what the shop owes"), { id, link: `/purchase-returns/${id}` });
    return { id, number, total };
  },
});
