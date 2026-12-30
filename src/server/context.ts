import "server-only";
import { z } from "zod";
import { fyOf, today } from "@/lib/dates";
import { Tx, UserError } from "./db";
import { checkSecret } from "./secrets";

export type User = {
  id: string; name: string; /** admin: the super admin, with an owner's rights in the shop that is open */ role: "owner" | "worker" | "admin";
  max_discount_bp: number; max_credit_per_bill: number | null; can_pay_out: boolean;
};
export type Ctx = { tx: Tx; businessId: string; user: User; deviceId: string | null; today: string };

export const isOwner = (ctx: Pick<Ctx, "user">) => ctx.user.role !== "worker";
export const mayPayOut = (ctx: Pick<Ctx, "user">) => isOwner(ctx) || ctx.user.can_pay_out;

export async function loadUser(tx: Tx, id: string): Promise<User | null> {
  return tx.maybe<User>("select id, name, role, max_discount_bp, max_credit_per_bill, can_pay_out from users where id = $1 and active", [id]);
}

export type Action<I extends z.ZodType, O> = {
  input: I;
  /** Only an owner may call this */
  owner?: boolean;
  run: (ctx: Ctx, input: z.output<I>) => Promise<O>;
};
/** Everything that changes data is an action. See docs/ARCHITECTURE.md. */
export const action = <I extends z.ZodType, O>(a: Action<I, O>) => a;

/**
 * One save at a time per business. This is what makes bill numbers gapless and stops two people
 * selling the same last sheet. Saves take milliseconds, so nobody notices the wait.
 */
export const lockBusiness = (ctx: Ctx) => ctx.tx.one("select id from businesses where id = $1 for no key update", [ctx.businessId]);

export async function log(
  ctx: Ctx, act: string, summary: string,
  more: { id?: string; link?: string; detail?: unknown; approvedBy?: string } = {},
) {
  await ctx.tx.insert("change_log", {
    business_id: ctx.businessId, user_id: ctx.user.id, user_name: ctx.user.name, action: act,
    summary: more.approvedBy ? `${summary}. OK given by ${more.approvedBy}` : summary,
    subject_id: more.id, link: more.link ?? "", detail: more.detail === undefined ? null : JSON.stringify(more.detail),
  });
}

const LETTERS = { bill: "", credit_note: "CN", receipt: "R", voucher: "PV", purchase: "P", purchase_return: "PR" } as const;
/** So a bill prefix never makes a bill look like something else */
export const TAKEN_LETTERS: string[] = Object.values(LETTERS).filter(Boolean);
/** Call this inside the same transaction as the record that uses the number. Never fill gaps by hand. `day` is the date on the record. */
export async function nextNumber(ctx: Ctx, kind: keyof typeof LETTERS, day = ctx.today) {
  const fy = fyOf(day);
  const { seq } = await ctx.tx.one<{ seq: number }>(
    `insert into counters (business_id, kind, fy, next) values ($1, $2, $3, 2)
     on conflict (business_id, kind, fy) do update set next = counters.next + 1 returning next - 1 as seq`,
    [ctx.businessId, kind, fy],
  );
  const { bill_prefix } = await ctx.tx.one("select bill_prefix from businesses where id = $1", [ctx.businessId]);
  const head = LETTERS[kind] + bill_prefix;
  return { fy, seq, number: `${head ? head + "/" : ""}${fy}/${seq}` };
}

export const MAX_TRIES = 5;
export const LOCK_MINUTES = 15;

/** Adds a wrong try and locks the person out for a while after five. The error is saved, not rolled back. */
export async function wrongTry(tx: Tx, userId: string, message: string): Promise<never> {
  await tx.many(
    `update users set failed_tries = case when failed_tries + 1 >= $2 then 0 else failed_tries + 1 end,
       locked_until = case when failed_tries + 1 >= $2 then now() + make_interval(mins => $3) else locked_until end where id = $1`,
    [userId, MAX_TRIES, LOCK_MINUTES],
  );
  throw new UserError(message, { keep: true, code: "wrong" });
}
export async function checkLocked(tx: Tx, userId: string) {
  const u = await tx.one("select locked_until > now() as locked from users where id = $1", [userId]);
  if (u.locked) throw new UserError(`Too many wrong tries. Wait ${LOCK_MINUTES} minutes and try again.`, { code: "locked" });
}

/** An owner types their PIN on a worker's screen. Wrong tries count against the worker. */
export async function ownerByPin(ctx: Ctx, pin: string): Promise<{ id: string; name: string }> {
  await checkLocked(ctx.tx, ctx.user.id);
  for (const o of await ctx.tx.many("select id, name, pin_hash from users where role = 'owner' and active and pin_hash is not null"))
    if (await checkSecret(pin, o.pin_hash)) return { id: o.id, name: o.name };
  return wrongTry(ctx.tx, ctx.user.id, "That is not the owner's PIN");
}

export const makeCtx = (tx: Tx, businessId: string, user: User, deviceId: string | null = null): Ctx =>
  ({ tx, businessId, user, deviceId, today: today() });
