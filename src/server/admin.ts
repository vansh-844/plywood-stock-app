import "server-only";
import { z } from "zod";
import { LOCK_MINUTES, MAX_TRIES } from "./context";
import { inBusiness, UserError, type Tx } from "./db";
import * as f from "./inputs";
import { checkInput } from "./run";
import { checkSecret, hashSecret, newToken, sha256 } from "./secrets";

/**
 * The super admin, who opens new shops and can work in every shop with the owner's rights.
 * Nothing here can read a table of another shop. It calls the admin_* functions of 0003_super_admin.sql,
 * and each of those checks `token`, the hash of the super admin's own sign-in.
 */
export type Admin = { id: string; name: string; phone: string; token: string; /** The shop that is open now, and their row in it */ shopId: string | null; userId: string | null };
export type AdminCtx = { tx: Tx; admin: Admin };
export const ADMIN_HOURS = 14;

const outside = <T>(work: (tx: Tx) => Promise<T>) => inBusiness(null, work);

/** Checks phone and password. The try is counted and saved before the password is looked at. */
async function checkAdmin(phone: string, password: string, wrong: string) {
  const a = await outside((tx) => tx.maybe<{ admin_id: string; password_hash: string | null }>("select * from auth_admin_try($1, $2, $3)", [phone, MAX_TRIES, LOCK_MINUTES]));
  if (a && !a.password_hash) throw new UserError(`Too many wrong tries. Wait ${LOCK_MINUTES} minutes and try again.`, { code: "locked" });
  if (!(await checkSecret(password, a?.password_hash ?? null)) || !a) throw new UserError(wrong, { code: "wrong" });
  return { id: a.admin_id, hash: a.password_hash! };
}

/** Gives the secret for the cookie. */
export async function startAdmin(phone: string, password: string): Promise<string> {
  const a = await checkAdmin(phone, password, "Wrong phone number or password"), token = newToken();
  const { ok } = await outside((tx) => tx.one("select auth_admin_start($1, $2, $3, $4) as ok", [a.id, a.hash, sha256(token), ADMIN_HOURS]));
  if (!ok) throw new UserError("Wrong phone number or password", { code: "wrong" });
  return token;
}
export async function findAdmin(secret: string): Promise<Admin | null> {
  const token = sha256(secret);
  const r = await outside((tx) => tx.maybe("select * from auth_admin_session($1)", [token]));
  return r && { id: r.admin_id, name: r.name, phone: r.phone, token, shopId: r.user_id && r.business_id, userId: r.user_id };
}
export const endAdmin = (secret: string) => outside((tx) => tx.many("select admin_sign_out($1)", [sha256(secret)]));

export type ShopRow = { id: string; name: string; stateCode: string; active: boolean; owners: string | null; lastBill: string | null };
export const shops = ({ tx, admin }: AdminCtx) =>
  tx.many<ShopRow>(`select id, name, state_code as "stateCode", active, owners, last_bill as "lastBill" from admin_shops($1)`, [admin.token]);
export type OwnerRow = { id: string; name: string; phone: string; active: boolean };
export const owners = ({ tx, admin }: AdminCtx, shopId: string) => tx.many<OwnerRow>("select * from admin_owners($1, $2)", [admin.token, shopId]);

type AdminAction<I extends z.ZodType, O> = { input: I; run: (ctx: AdminCtx, input: z.output<I>) => Promise<O> };
const action = <I extends z.ZodType, O>(a: AdminAction<I, O>) => a;
const ownerPhone = f.phone.refine((p) => p !== "", "Enter the phone number");

/** A phone number signs in to one shop, so it can belong to one owner only. */
async function onePhone<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (e) {
    if ((e as { constraint?: string }).constraint === "users_phone_key") throw new UserError("An owner already uses this phone number. Use another one");
    throw e;
  }
}

/** What a super admin does outside a shop. Called by name through /api/do/[name], like the shop's actions. */
export const adminActions = {
  createShop: action({
    /** requestId becomes the shop's id, so pressing twice opens one shop */
    input: z.object({ requestId: f.id, name: f.name, stateCode: f.state, ownerName: f.name, phone: ownerPhone, password: f.password, pin: f.pin }),
    async run({ tx, admin }, i) {
      await onePhone(tx.many("select admin_create_shop($1, $2, $3, $4, $5, $6, $7, $8)", [admin.token, i.requestId, i.name, i.stateCode, i.ownerName, i.phone, await hashSecret(i.password), await hashSecret(i.pin)]));
      return { id: i.requestId };
    },
  }),
  saveOwner: action({
    input: z.object({ shopId: f.id, id: f.id.nullable().default(null), name: f.name, phone: ownerPhone, password: f.password.nullable().default(null), pin: f.pin.nullable().default(null), active: z.boolean().default(true) }),
    async run({ tx, admin }, i) {
      if (!i.id && (!i.password || !i.pin)) throw new UserError("Choose a password and a PIN for them");
      const { ok } = await onePhone(tx.one("select admin_save_owner($1, $2, $3, $4, $5, $6, $7, $8) as ok",
        [admin.token, i.shopId, i.id, i.name, i.phone, i.password && (await hashSecret(i.password)), i.pin && (await hashSecret(i.pin)), i.active]));
      if (!ok) throw new UserError("Owner not found");
    },
  }),
  setShopActive: action({
    input: z.object({ shopId: f.id, active: z.boolean() }),
    async run({ tx, admin }, i) {
      if (!(await tx.one("select admin_set_shop_active($1, $2, $3) as ok", [admin.token, i.shopId, i.active])).ok) throw new UserError("Shop not found");
    },
  }),
  openShop: action({
    input: z.object({ shopId: f.id }),
    async run({ tx, admin }, i) {
      if (!(await tx.one("select admin_open_shop($1, $2) as ok", [admin.token, i.shopId])).ok) throw new UserError("Shop not found");
    },
  }),
  changeAdminPassword: action({
    input: z.object({ password: z.string().max(200), newPassword: f.adminPassword }),
    async run({ tx, admin }, i) {
      await checkAdmin(admin.phone, i.password, "That is not your current password");
      await tx.many("select admin_change_password($1, $2)", [admin.token, await hashSecret(i.newPassword)]);
    },
  }),
};
export type AdminActions = typeof adminActions;

export async function runAdminAction<I extends z.ZodType, O>(a: AdminAction<I, O>, admin: Admin, raw: unknown): Promise<O> {
  const input = checkInput(a.input, raw);
  return outside((tx) => a.run({ tx, admin }, input));
}
export const readAdmin = <T>(admin: Admin, work: (ctx: AdminCtx) => Promise<T>) => outside((tx) => work({ tx, admin }));
