import "server-only";
import { z } from "zod";
import { count } from "@/lib/labels";
import { inr } from "@/lib/money";
import { action, isOwner, lockBusiness, log, TAKEN_LETTERS, type Ctx } from "../context";
import { UserError } from "../db";
import * as f from "../inputs";
import { checkSecret, cleanCode, hashSecret, newCode, sha256 } from "../secrets";

export const customerInput = z.object({
  id: f.id.nullable().default(null),
  name: f.name, phone: f.phone.default(""), address: f.text(300).default(""), gstin: f.gstin.default(null), stateCode: f.state.nullable().default(null),
  /** Owner only. Left out: the shop's usual limit for a new customer, no change for an old one */
  creditLimit: f.paise.optional(),
  /** Owner only. Days they have to pay. Left out: the shop's usual days, or no change */
  paymentDays: f.days.optional(),
  /** Owner only. What they owed on the first day. Below 0 if the shop owed them */
  opening: f.signed.optional(),
  openingDate: f.day.nullable().default(null),
  again: z.boolean().default(false),
});
type Customer = z.output<typeof customerInput>;

/** Also used by the sheet upload. The caller holds the business lock. */
export async function writeCustomer(ctx: Ctx, c: Customer): Promise<string> {
  const { tx, businessId: business_id } = ctx;
  if (!isOwner(ctx) && (c.creditLimit !== undefined || c.paymentDays !== undefined || c.opening !== undefined)) throw new UserError("Only the owner sets the credit limit, the payment days and the first-day dues");
  if (c.openingDate && c.openingDate > ctx.today) throw new UserError("The date is in the future");
  if (c.phone && !c.again) {
    const same = await tx.maybe("select name from customers where phone = $1 and active and id is distinct from $2", [c.phone, c.id]);
    if (same) throw new UserError(`${same.name} already has this phone number`, { code: "repeat" });
  }
  const row = { name: c.name, phone: c.phone, address: c.address, gstin: c.gstin, state_code: c.gstin?.slice(0, 2) ?? c.stateCode };
  let id = c.id;
  if (id) {
    const old = await tx.maybe("select * from customers where id = $1", [id]);
    if (!old) throw new UserError("Party not found");
    const next = { ...row, credit_limit: c.creditLimit ?? old.credit_limit, payment_days: c.paymentDays ?? old.payment_days };
    const keys = Object.keys(next) as (keyof typeof next)[];
    await tx.many(`update customers set ${keys.map((k, i) => `${k} = $${i + 2}`).join(", ")} where id = $1`, [id, ...keys.map((k) => next[k])]);
    const changed = keys.filter((k) => old[k] !== next[k]);
    if (changed.length)
      await log(ctx, "customer", `Changed ${c.name}` + (old.credit_limit !== next.credit_limit ? `: credit limit ${inr(old.credit_limit)} to ${inr(next.credit_limit)}` : "") +
        (old.payment_days !== next.payment_days ? `: ${count(old.payment_days, "payment day")} to ${next.payment_days}` : ""),
        { id, link: `/customers/${id}`, detail: Object.fromEntries(changed.map((k) => [k, [old[k], next[k]]])) });
  } else {
    const shop = await tx.one("select default_credit_limit, default_payment_days from businesses where id = $1", [business_id]);
    id = await tx.insert("customers", { business_id, ...row, credit_limit: c.creditLimit ?? shop.default_credit_limit, payment_days: c.paymentDays ?? shop.default_payment_days });
    await log(ctx, "customer", `Added ${c.name}`, { id, link: `/customers/${id}` });
  }
  if (c.opening !== undefined) {
    // History is never edited, so a corrected first-day figure is added as the difference
    const was = await tx.one("select coalesce(sum(amount), 0) as n, min(entry_date) as day from customer_entries where customer_id = $1 and kind = 'opening'", [id]);
    if (c.opening !== was.n) {
      await tx.insert("customer_entries", { business_id, customer_id: id, entry_date: c.openingDate ?? was.day ?? ctx.today, kind: "opening", amount: c.opening - was.n, user_id: ctx.user.id });
      await log(ctx, "opening", `First-day dues of ${c.name} set to ${inr(c.opening)}` + (was.n ? `, was ${inr(was.n)}` : ""), { id, link: `/customers/${id}` });
    }
  }
  return id;
}
export const saveCustomer = action({
  input: customerInput,
  async run(ctx, c) {
    await lockBusiness(ctx);
    return { id: await writeCustomer(ctx, c) };
  },
});

export const saveSupplier = action({
  input: z.object({ id: f.id.nullable().default(null), name: f.name, phone: f.phone.default(""), address: f.text(300).default(""), gstin: f.gstin.default(null),
    /** Owner only. What the shop owed them on the first day. Below 0 if they owed the shop. Left out: no change */
    opening: f.signed.optional(),
  }),
  async run(ctx, s) {
    if (s.opening !== undefined && !isOwner(ctx)) throw new UserError("Only the owner sets what the shop owes a supplier");
    await lockBusiness(ctx);
    const row = [s.name, s.phone, s.address, s.gstin];
    if (s.id) {
      if (!(await ctx.tx.maybe("update suppliers set name = $2, phone = $3, address = $4, gstin = $5 where id = $1 returning id", [s.id, ...row]))) throw new UserError("Supplier not found");
      await log(ctx, "supplier", `Changed supplier ${s.name}`, { id: s.id, link: `/suppliers/${s.id}` });
      await openSupplier(ctx, s.id, s.name, s.opening);
      return { id: s.id };
    }
    const same = await ctx.tx.maybe("select id from suppliers where lower(name) = lower($1)", [s.name]);
    if (same) throw new UserError(`${s.name} is already a supplier. Choose it from the list`);
    const id = await ctx.tx.insert("suppliers", { business_id: ctx.businessId, name: s.name, phone: s.phone, address: s.address, gstin: s.gstin });
    await log(ctx, "supplier", `Added supplier ${s.name}`, { id, link: `/suppliers/${id}` });
    await openSupplier(ctx, id, s.name, s.opening);
    return { id };
  },
});
async function openSupplier(ctx: Ctx, supplier_id: string, name: string, opening?: number) {
  if (opening === undefined) return;
  const was = await ctx.tx.one("select coalesce(sum(amount), 0)::bigint as n, min(entry_date) as day from supplier_entries where supplier_id = $1 and kind = 'opening'", [supplier_id]);
  if (opening === was.n) return;
  await ctx.tx.insert("supplier_entries", { business_id: ctx.businessId, supplier_id, entry_date: was.day ?? ctx.today, kind: "opening", amount: opening - was.n, user_id: ctx.user.id });
  await log(ctx, "opening", `What the shop owed ${name} at the start set to ${inr(opening)}` + (was.n ? `, was ${inr(was.n)}` : ""), { id: supplier_id, link: `/suppliers/${supplier_id}` });
}

export const saveWorker = action({
  owner: true,
  input: z.object({
    id: f.id.nullable().default(null), name: f.name, pin: f.pin.nullable().default(null), maxDiscountBp: z.number().int().min(0).max(10_000),
    maxCreditPerBill: f.paise.nullable().default(null), canPayOut: z.boolean().default(false), active: z.boolean().default(true),
  }),
  async run(ctx, w) {
    if (!w.id && !w.pin) throw new UserError("Choose a PIN for them");
    const pin_hash = w.pin ? await hashSecret(w.pin) : null;
    let id = w.id;
    if (id) {
      const r = await ctx.tx.maybe(
        `update users set name = $2, max_discount_bp = $3, max_credit_per_bill = $4, can_pay_out = $5, active = $6, pin_hash = coalesce($7, pin_hash), failed_tries = 0, locked_until = null
          where id = $1 and role = 'worker' returning id`, [id, w.name, w.maxDiscountBp, w.maxCreditPerBill, w.canPayOut, w.active, pin_hash]);
      if (!r) throw new UserError("Worker not found");
      await ctx.tx.many("update staff set name = $2 where user_id = $1", [id, w.name]);
      if (w.pin || !w.active) await ctx.tx.many("update sessions set ended_at = now() where user_id = $1 and ended_at is null", [id]);
    } else {
      id = await ctx.tx.insert("users", { business_id: ctx.businessId, name: w.name, role: "worker", pin_hash, max_discount_bp: w.maxDiscountBp, max_credit_per_bill: w.maxCreditPerBill, can_pay_out: w.canPayOut, active: w.active });
      // Salary and advances can be written for them at once
      await ctx.tx.insert("staff", { business_id: ctx.businessId, name: w.name, user_id: id });
    }
    await log(ctx, "people", `${w.id ? "Changed" : "Added"} ${w.name}: prices down to ${w.maxDiscountBp / 100}% below normal` + (w.active ? "" : ", can no longer sign in") + (w.pin && w.id ? ", new PIN" : ""), { id, link: "/settings/people" });
    return { id };
  },
});

export const changeMySecrets = action({
  owner: true,
  input: z.object({ password: z.string().max(200), newPin: f.pin.nullable().default(null), newPassword: f.password.nullable().default(null) }),
  async run(ctx, i) {
    const u = await ctx.tx.one("select password_hash from users where id = $1", [ctx.user.id]);
    if (!(await checkSecret(i.password, u.password_hash))) throw new UserError("That is not your current password");
    if (i.newPin) await ctx.tx.many("update users set pin_hash = $2 where id = $1", [ctx.user.id, await hashSecret(i.newPin)]);
    if (i.newPassword) await ctx.tx.many("update users set password_hash = $2 where id = $1", [ctx.user.id, await hashSecret(i.newPassword)]);
    await log(ctx, "people", `${ctx.user.name} changed their ${[i.newPin && "PIN", i.newPassword && "password"].filter(Boolean).join(" and ")}`);
  },
});

/** A code that lets one phone or laptop show the shop's sign-in page. Good for 15 minutes, once. */
export const makeDeviceCode = action({
  owner: true,
  input: z.object({ label: f.name }),
  async run(ctx, { label }) {
    const code = newCode();
    await ctx.tx.insert("device_codes", { business_id: ctx.businessId, code_hash: sha256(cleanCode(code)), label, expires_at: new Date(Date.now() + 15 * 60_000) });
    await log(ctx, "device", `Made a code to add ${label}`, { link: "/settings/people" });
    return { code };
  },
});
export const removeDevice = action({
  owner: true,
  input: z.object({ id: f.id }),
  async run(ctx, { id }) {
    const d = await ctx.tx.maybe("update devices set revoked_at = now() where id = $1 and revoked_at is null returning label", [id]);
    if (!d) throw new UserError("Already removed");
    await log(ctx, "device", `Removed ${d.label}. It can no longer sign in`, { link: "/settings/people" });
  },
});

export const saveShop = action({
  owner: true,
  input: z.object({
    name: f.name, address: f.text(300), phone: f.phone, gstin: f.gstin, stateCode: f.state, billFooter: f.text(500), defaultCreditLimit: f.paise,
    /** For new parties. Left out: no change */
    defaultPaymentDays: f.days.optional(),
    /** Where a worker's request for an OK is sent. Left out: no change */
    approvalPhone: f.phone.optional(),
    billPrefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{0,2}$/, "Use up to 2 letters or digits"),
  }),
  async run(ctx, s) {
    if (s.gstin && s.gstin.slice(0, 2) !== s.stateCode) throw new UserError("The state does not match the GST number");
    const old = await ctx.tx.one("select default_payment_days, approval_phone, bill_prefix from businesses where id = $1", [ctx.businessId]);
    if (s.billPrefix !== old.bill_prefix && TAKEN_LETTERS.includes(s.billPrefix)) throw new UserError(`${TAKEN_LETTERS.join(", ")} are already used by the app. Choose other letters`);
    await ctx.tx.many(
      `update businesses set name = $2, address = $3, phone = $4, gstin = $5, state_code = $6, bill_footer = $7, default_credit_limit = $8, bill_prefix = $9, default_payment_days = $10, approval_phone = $11 where id = $1`,
      [ctx.businessId, s.name, s.address, s.phone, s.gstin, s.stateCode, s.billFooter, s.defaultCreditLimit, s.billPrefix, s.defaultPaymentDays ?? old.default_payment_days, s.approvalPhone ?? old.approval_phone]);
    await log(ctx, "shop", "Changed the shop's details", { link: "/settings", detail: s });
  },
});
