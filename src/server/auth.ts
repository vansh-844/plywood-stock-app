import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { safeNext } from "@/lib/next";
import { endAdmin, findAdmin, readAdmin, startAdmin, ADMIN_HOURS, type Admin, type AdminCtx } from "./admin";
import { checkLocked, loadUser, makeCtx, wrongTry, type Ctx, type User } from "./context";
import { inBusiness, UserError, type Tx } from "./db";
import { checkSecret, cleanCode, newToken, sha256 } from "./secrets";

/**
 * Two cookies. shop_device says this phone or laptop belongs to a shop, and lasts a year.
 * shop_session says who is using it, and lasts 14 hours. A PIN only works together with a device,
 * so nobody can guess PINs from outside the shop.
 * The super admin has one cookie of their own, shop_admin, and needs no device. It comes first if both are there.
 */
const DEVICE = "shop_device", SESSION = "shop_session", ADMIN = "shop_admin";
const SESSION_HOURS = 14, DEVICE_DAYS = 365;

type Found = { businessId: string; user: User; deviceId: string | null };

export const currentAdmin = cache(async (): Promise<Admin | null> => {
  const secret = (await cookies()).get(ADMIN)?.value;
  return secret ? findAdmin(secret) : null;
});
async function adminInShop(businessId: string, userId: string): Promise<Found | null> {
  const user = await inBusiness(businessId, (tx) => loadUser(tx, userId));
  return user && { businessId, user, deviceId: null };
}

export const currentUser = cache(async (): Promise<Found | null> => {
  const admin = await currentAdmin();
  if (admin) return admin.shopId && admin.userId ? adminInShop(admin.shopId, admin.userId) : null;
  const jar = await cookies();
  const s = jar.get(SESSION)?.value, d = jar.get(DEVICE)?.value;
  return s && d ? findSession(s, d) : null;
});

export async function findSession(session: string, device: string): Promise<Found | null> {
  const row = await inBusiness(null, (tx) => tx.maybe("select * from auth_session($1, $2)", [sha256(session), sha256(device)]));
  if (!row) return null;
  const user = await inBusiness(row.business_id, (tx) => loadUser(tx, row.user_id));
  return user && { businessId: row.business_id, user, deviceId: row.device_id };
}

/** Who is looking at a page. Sends people who are not signed in to the sign-in page, and workers away from the owner's pages. */
export async function signedIn(more: { owner?: boolean } = {}): Promise<Found> {
  const who = await currentUser();
  if (!who) {
    const next = safeNext((await headers()).get("x-next"));
    redirect((await currentAdmin()) ? "/admin" : next === "/" ? "/sign-in" : `/sign-in?next=${next}`);
  }
  if (more.owner && who.user.role === "worker") redirect("/sales");
  return who;
}
/** For pages: `signedIn`, then reads what the page shows. */
export async function read<T>(work: (ctx: Ctx) => Promise<T>, more: { owner?: boolean } = {}): Promise<T> {
  const who = await signedIn(more);
  return inBusiness(who.businessId, (tx) => work(makeCtx(tx, who.businessId, who.user, who.deviceId)));
}

/** For the super admin's own pages. */
export async function readAsAdmin<T>(work: (ctx: AdminCtx) => Promise<T>): Promise<T> {
  const admin = await currentAdmin();
  if (!admin) redirect("/admin/sign-in");
  return readAdmin(admin, work);
}

/** The shop this device belongs to, and the names that can sign in on it. */
export async function deviceShop() {
  const token = (await cookies()).get(DEVICE)?.value;
  if (!token) return null;
  const d = await inBusiness(null, (tx) => tx.maybe("select * from auth_device($1)", [sha256(token)]));
  if (!d) return null;
  return inBusiness(d.business_id, async (tx) => ({
    businessId: d.business_id as string, deviceId: d.device_id as string,
    name: (await tx.one("select name from businesses where id = $1", [d.business_id])).name as string,
    people: await tx.many<{ id: string; name: string; role: string }>("select id, name, role from users where active and pin_hash is not null order by role, name"),
  }));
}

export async function addDevice(tx: Tx, businessId: string, label: string) {
  const token = newToken();
  const id = await tx.insert("devices", { business_id: businessId, label, token_hash: sha256(token) });
  return { token, id };
}
export async function addSession(tx: Tx, businessId: string, userId: string, deviceId: string) {
  if (!(await tx.one("select active from businesses where id = $1", [businessId])).active) throw new UserError("This shop is switched off. Talk to the person who looks after the app");
  const token = newToken();
  await tx.insert("sessions", { business_id: businessId, user_id: userId, device_id: deviceId, token_hash: sha256(token), expires_at: new Date(Date.now() + SESSION_HOURS * 3_600_000) });
  return token;
}

/** Checks a password or PIN, with a lock after repeated wrong tries. */
export async function checkUserSecret(tx: Tx, userId: string, secret: string, kind: "password" | "pin") {
  await checkLocked(tx, userId);
  const u = await tx.maybe(`select ${kind === "pin" ? "pin_hash" : "password_hash"} as h from users where id = $1 and active`, [userId]);
  if (!(await checkSecret(secret, u?.h ?? null)))
    await wrongTry(tx, userId, kind === "pin" ? "Wrong PIN" : "Wrong phone number or password");
  await tx.many("update users set failed_tries = 0, locked_until = null where id = $1", [userId]);
}

const opts = (seconds: number) => ({ httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: seconds });
const setDevice = async (t: string) => void (await cookies()).set(DEVICE, t, opts(DEVICE_DAYS * 86_400));
async function setSession(t: string) {
  await signOut();
  (await cookies()).set(SESSION, t, opts(SESSION_HOURS * 3600));
}

/** From any phone or laptop. It does not add the device to a shop, so no worker can sign in there afterwards. */
export async function signInAdmin(phone: string, password: string) {
  const secret = await startAdmin(phone, password);
  await signOut();
  (await cookies()).set(ADMIN, secret, opts(ADMIN_HOURS * 3600));
}

/** Owner, from any device. Signing in here also allows the device. */
export async function signInOwner(phone: string, password: string, label: string) {
  const found = await inBusiness(null, (tx) => tx.maybe("select * from auth_owner_by_phone($1)", [phone]));
  if (!found) {
    await checkSecret(password, null);
    throw new UserError("Wrong phone number or password", { code: "wrong" });
  }
  const shop = await deviceShop();
  const out = await inBusiness(found.business_id, async (tx) => {
    await checkUserSecret(tx, found.user_id, password, "password");
    const device = shop?.businessId === found.business_id ? { token: null, id: shop!.deviceId } : await addDevice(tx, found.business_id, label);
    return { device, session: await addSession(tx, found.business_id, found.user_id, device.id) };
  });
  if (out.device.token) await setDevice(out.device.token);
  await setSession(out.session);
}

export async function signInPin(userId: string, pin: string) {
  const shop = await deviceShop();
  if (!shop) throw new UserError("This phone is not added to the shop yet", { code: "device" });
  await setSession(await inBusiness(shop.businessId, async (tx) => {
    await checkUserSecret(tx, userId, pin, "pin");
    return addSession(tx, shop.businessId, userId, shop.deviceId);
  }));
}

export async function redeemDeviceCode(code: string) {
  const got = await inBusiness(null, (tx) => tx.maybe("select * from auth_use_device_code($1)", [sha256(cleanCode(code))]));
  if (!got) throw new UserError("This code is wrong or too old. Ask the owner for a new one");
  await setDevice((await inBusiness(got.business_id, (tx) => addDevice(tx, got.business_id, got.label))).token);
}

export async function signOut() {
  const jar = await cookies();
  const a = jar.get(ADMIN)?.value, s = jar.get(SESSION)?.value, d = jar.get(DEVICE)?.value;
  if (a) {
    await endAdmin(a);
    jar.delete(ADMIN);
  }
  const who = s && d && (await findSession(s, d));
  if (who) await inBusiness(who.businessId, (tx) => tx.many("update sessions set ended_at = now() where token_hash = $1", [sha256(s)]));
  if (s) jar.delete(SESSION);
}
