import { randomInt } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import type { z } from "zod";
import { adminActions, endAdmin, findAdmin, owners, readAdmin, runAdminAction, shops, startAdmin, type Admin, type AdminActions } from "@/server/admin";
import { addDevice, addSession, checkUserSecret, findSession } from "@/server/auth";
import { loadUser } from "@/server/context";
import { inBusiness } from "@/server/db";
import { changes, workers } from "@/server/queries";
import { runAction } from "@/server/run";
import { actions } from "@/server/actions";
import { saveAdmin } from "@/server/setup";
import { asAdmin, booksAreRight, openShop, sell, uuid, type Shop } from "./shop";

const PASSWORD = "a-long-password";
const newPhone = () => String(6e9 + randomInt(3.9e9));
const make = async (name = "Asha") => {
  const phone = newPhone();
  await asAdmin((tx) => saveAdmin(tx, { name, phone, password: PASSWORD }));
  const secret = await startAdmin(phone, PASSWORD);
  return { phone, secret, me: async () => (await findAdmin(secret))! };
};
const act = <K extends keyof AdminActions>(admin: Admin, name: K, input: z.input<AdminActions[K]["input"]>) =>
  runAdminAction(adminActions[name] as never, admin, input) as Promise<Awaited<ReturnType<AdminActions[K]["run"]>>>;

let a: Shop, b: Shop, boss: Awaited<ReturnType<typeof make>>, admin: Admin;
beforeAll(async () => {
  [a, b, boss] = await Promise.all([openShop(), openShop(), make()]);
  admin = await boss.me();
});
/** The super admin's own user in a shop, as the app finds it from the cookie */
const enter = async (who: typeof boss, shopId: string) => {
  await act(await who.me(), "openShop", { shopId });
  const m = await who.me();
  expect(m.shopId).toBe(shopId);
  return { businessId: shopId, user: (await inBusiness(shopId, (tx) => loadUser(tx, m.userId!)))! };
};

describe("the app's login and the super admin's tables", () => {
  it.each(["select * from admins", "select * from admin_sessions", "insert into admins (name, phone, password_hash) values ('x', '9999999999', 'x')", "update admins set password_hash = 'x'",
    "insert into users (business_id, name, role, admin_id) select current_business(), 'x', 'admin', gen_random_uuid()",
    "select admin_by_token('x')", "select admin_user_in(null, null)", "select admin_note(null, null, '', '', null)"])("refuses: %s", async (sql) => {
    await expect(a.db(sql)).rejects.toThrow(/permission denied/);
  });
  it("cannot make a super admin's row or turn a user into one", async () => {
    await expect(a.db("insert into users (business_id, name, role) values ($1, 'x', 'admin')", [a.businessId])).rejects.toThrow(/users_admin_check/);
  });
  it("leaves no function open to everyone", async () => {
    expect(await asAdmin((tx) => tx.many(
      `select p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proacl is null or exists (select 1 from aclexplode(p.proacl) x where x.grantee = 0)) and p.prosecdef`))).toEqual([]);
  });
  it.each(["", "x", "wrong token"])("every admin function refuses the token %j, also from inside a shop", async (t) => {
    const calls: [string, unknown[]][] = [
      ["select * from admin_shops($1)", [t]], ["select * from admin_owners($1, $2)", [t, b.businessId]],
      ["select admin_create_shop($1, gen_random_uuid(), 'x', '07', 'x', '9999999999', 'x', 'x')", [t]],
      ["select admin_save_owner($1, $2, null, 'x', '9999999999', 'x', 'x', true)", [t, b.businessId]],
      ["select admin_set_shop_active($1, $2, false)", [t, b.businessId]], ["select admin_open_shop($1, $2)", [t, b.businessId]], ["select admin_change_password($1, 'x')", [t]],
    ];
    for (const [sql, p] of calls) await expect(a.db(sql, p), sql).rejects.toThrow(/not a super admin/);
  });
});

describe("signing in as super admin", () => {
  it("needs the right password, and signing out ends it", async () => {
    const m = await make();
    expect(await m.me()).toMatchObject({ name: "Asha", phone: m.phone, shopId: null });
    await expect(startAdmin(m.phone, "wrong-password")).rejects.toThrow("Wrong phone number or password");
    await expect(startAdmin(newPhone(), PASSWORD)).rejects.toThrow("Wrong phone number or password");
    expect(await findAdmin("made up")).toBeNull();
    await endAdmin(m.secret);
    expect(await findAdmin(m.secret)).toBeNull();
  });
  it("ends by itself", async () => {
    const m = await make();
    await asAdmin((tx) => tx.many("update admin_sessions s set expires_at = now() from admins x where x.id = s.admin_id and x.phone = $1", [m.phone]));
    expect(await findAdmin(m.secret)).toBeNull();
  });
  it("locks after five wrong tries, also when all come at once", async () => {
    const m = await make();
    const all = await Promise.allSettled(Array.from({ length: 12 }, () => startAdmin(m.phone, "wrong-password")));
    const said = all.map((r) => (r as PromiseRejectedResult).reason.message as string);
    expect(said.filter((s) => s.startsWith("Wrong"))).toHaveLength(5);
    expect(said.filter((s) => s.startsWith("Too many"))).toHaveLength(7);
    await expect(startAdmin(m.phone, PASSWORD)).rejects.toThrow(/Too many/);
  });
  it("a right password after four wrong ones starts the count again", async () => {
    const m = await make();
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 4; i++) await expect(startAdmin(m.phone, "wrong-password")).rejects.toThrow(/Wrong/);
      await startAdmin(m.phone, PASSWORD);
    }
  });
  it("changes the password only with the current one, and signs out other places", async () => {
    const m = await make(), other = await startAdmin(m.phone, PASSWORD);
    await expect(act(await m.me(), "changeAdminPassword", { password: "wrong-password", newPassword: "another-long-one" })).rejects.toThrow("not your current password");
    await expect(act(await m.me(), "changeAdminPassword", { password: PASSWORD, newPassword: "short" })).rejects.toThrow("at least 12");
    await act(await m.me(), "changeAdminPassword", { password: PASSWORD, newPassword: "another-long-one" });
    expect(await findAdmin(other)).toBeNull();
    expect(await m.me()).not.toBeNull();
    await expect(startAdmin(m.phone, PASSWORD)).rejects.toThrow(/Wrong/);
    await startAdmin(m.phone, "another-long-one");
  });
  it("setting the password again from the terminal keeps one super admin and signs out everywhere", async () => {
    const m = await make();
    await asAdmin((tx) => saveAdmin(tx, { name: "Asha", phone: m.phone, password: "another-long-one" }));
    expect(await findAdmin(m.secret)).toBeNull();
    await startAdmin(m.phone, "another-long-one");
    expect(await asAdmin((tx) => tx.many("select id from admins where phone = $1", [m.phone]))).toHaveLength(1);
  });
  it("an owner's phone and password do not open the super admin's page", async () => {
    const [o] = await a.db<{ phone: string }>("select phone from users where role = 'owner'");
    await expect(startAdmin(o.phone, "password-1")).rejects.toThrow(/Wrong/);
  });
});

describe("shops", () => {
  const shop = (more = {}) => ({ requestId: uuid() as string, name: "New Ply", stateCode: "27", ownerName: "Meena", phone: newPhone(), password: "password-1", pin: "2468", ...more });

  it("lists every shop", async () => {
    const ids = (await readAdmin(admin, shops)).map((s) => s.id);
    expect(ids).toEqual(expect.arrayContaining([a.businessId, b.businessId]));
    expect(await readAdmin(admin, (c) => owners(c, a.businessId))).toEqual([expect.objectContaining({ name: "Dad", active: true })]);
  });
  it("opens a shop that its owner can use, once, however often it is pressed", async () => {
    const s = shop();
    expect(await act(admin, "createShop", s)).toEqual({ id: s.requestId });
    expect(await act(admin, "createShop", s)).toEqual({ id: s.requestId });
    const own = (await readAdmin(admin, (c) => owners(c, s.requestId)));
    expect(own).toHaveLength(1);
    await inBusiness(s.requestId, async (tx) => {
      await checkUserSecret(tx, own[0].id, "password-1", "password");
      await checkUserSecret(tx, own[0].id, "2468", "pin");
      expect(await tx.many("select name, state_code from businesses")).toEqual([{ name: "New Ply", state_code: "27" }]);
      expect(await tx.many("select user_name, summary from change_log")).toEqual([{ user_name: "Asha (super admin)", summary: "Opened the shop New Ply with Meena as owner" }]);
    });
    const owner = { businessId: s.requestId, user: (await inBusiness(s.requestId, (tx) => loadUser(tx, own[0].id)))! };
    await runAction(actions.saveWorker, owner, { name: "Raju", pin: "1357", maxDiscountBp: 0 });
  });
  it("says so when the phone number is taken, and opens nothing", async () => {
    const s = shop();
    await act(admin, "createShop", s);
    const again = shop({ phone: s.phone });
    await expect(act(admin, "createShop", again)).rejects.toThrow("already uses this phone number");
    expect((await readAdmin(admin, shops)).some((x) => x.id === again.requestId)).toBe(false);
    await expect(act(admin, "createShop", shop({ phone: "" }))).rejects.toThrow("Enter the phone number");
    await expect(act(admin, "createShop", shop({ password: "short" }))).rejects.toThrow("at least 8");
  });
  it("gives an owner a new password and signs them out", async () => {
    const [o] = await readAdmin(admin, (c) => owners(c, b.businessId));
    const d = await inBusiness(b.businessId, (tx) => addDevice(tx, b.businessId, "Phone"));
    const session = await inBusiness(b.businessId, (tx) => addSession(tx, b.businessId, o.id, d.id));
    await act(admin, "saveOwner", { shopId: b.businessId, ...o, name: "Dad" });
    expect(await findSession(session, d.token)).not.toBeNull();
    await act(admin, "saveOwner", { shopId: b.businessId, ...o, password: "password-2" });
    expect(await findSession(session, d.token)).toBeNull();
    const check = (p: string) => inBusiness(b.businessId, (tx) => checkUserSecret(tx, o.id, p, "password"));
    await expect(check("password-1")).rejects.toThrow(/Wrong/);
    await check("password-2");
    expect((await b.db<{ summary: string }>("select summary from change_log order by seq desc limit 1"))[0].summary).toBe("Changed owner Dad, new password");
  });
  it("does not change an owner through another shop, or a worker as if they were an owner", async () => {
    const [o] = await readAdmin(admin, (c) => owners(c, b.businessId));
    await expect(act(admin, "saveOwner", { shopId: a.businessId, id: o.id, name: "X", phone: newPhone() })).rejects.toThrow("Owner not found");
    await expect(act(admin, "saveOwner", { shopId: a.businessId, id: a.workerId, name: "X", phone: newPhone() })).rejects.toThrow("Owner not found");
  });
  it("switching a shop off signs everyone out and keeps them out, until it is on again", async () => {
    const s = await openShop();
    const d = await inBusiness(s.businessId, (tx) => addDevice(tx, s.businessId, "Counter"));
    const start = () => inBusiness(s.businessId, (tx) => addSession(tx, s.businessId, s.workerId, d.id));
    const session = await start();
    await act(admin, "setShopActive", { shopId: s.businessId, active: false });
    expect(await findSession(session, d.token)).toBeNull();
    await expect(start()).rejects.toThrow("switched off");
    expect((await enter(await make(), s.businessId)).user.role).toBe("admin"); // can still look inside
    await act(admin, "setShopActive", { shopId: s.businessId, active: true });
    expect(await findSession(await start(), d.token)).not.toBeNull();
  });
});

describe("working inside a shop", () => {
  it("has the owner's rights, and the history names the super admin", async () => {
    const who = await enter(boss, a.businessId), call = a.as(who.user);
    await call("saveWorker", { name: "Raju", pin: "1357", maxDiscountBp: 100 });
    const bill = await sell(call, { customerId: a.ramesh, lines: [a.sheets(1, { rate: 5000 })], payments: [] }); // over any worker's discount
    await a.owner("cancelBill", { id: bill.id, reason: "Only a test", money: "undo" });
    const log = await a.db<{ user_name: string; summary: string }>("select user_name, summary from change_log order by seq desc limit 3");
    expect(log.map((l) => l.user_name)).toEqual(["Dad", "Asha (super admin)", "Asha (super admin)"]);
    expect((await a.db<{ name: string }>("select u.name from bills b join users u on u.id = b.created_by where b.id = $1", [bill.id]))[0].name).toBe("Asha (super admin)");
  });
  it("sees only the shop that is open, also through the shop's own rules", async () => {
    const who = await enter(boss, a.businessId);
    await expect(sell(a.as(who.user), { customerId: b.ramesh, lines: [a.hinges(1)] })).rejects.toThrow();
    expect(await a.db("select id from customers where business_id <> $1", [a.businessId])).toEqual([]);
    const next = await enter(boss, b.businessId);
    expect(next.user.id).not.toBe(who.user.id);
    expect((await boss.me()).shopId).toBe(b.businessId);
  });
  it("two places can have two shops open", async () => {
    const second = await startAdmin(boss.phone, PASSWORD);
    await enter(boss, a.businessId);
    await act((await findAdmin(second))!, "openShop", { shopId: b.businessId });
    expect((await boss.me()).shopId).toBe(a.businessId);
    expect((await findAdmin(second))!.shopId).toBe(b.businessId);
  });
  it("is not a worker or an owner in the shop's lists, and has no PIN there", async () => {
    const { user } = await enter(boss, a.businessId);
    const ctx = { businessId: a.businessId, user, deviceId: null, today: "2026-12-29" };
    expect((await inBusiness(a.businessId, (tx) => workers({ ...ctx, tx }))).map((w) => w.id)).not.toContain(user.id);
    expect((await readAdmin(admin, (c) => owners(c, a.businessId))).map((o) => o.id)).not.toContain(user.id);
    await expect(inBusiness(a.businessId, (tx) => checkUserSecret(tx, user.id, "1234", "pin"))).rejects.toThrow(/Wrong/);
    await expect(a.owner("saveWorker", { id: user.id, name: "Mine", maxDiscountBp: 0, active: false })).rejects.toThrow("Worker not found");
    expect((await inBusiness(a.businessId, (tx) => changes({ ...ctx, tx }, {}))).length).toBeGreaterThan(0);
  });
  it("a worker still cannot do what only an owner can", async () => {
    await expect(a.worker("saveWorker", { name: "X", pin: "1234", maxDiscountBp: 0 })).rejects.toThrow("Only the owner");
  });
  it("the books still match", async () => expect(await booksAreRight()).toEqual([]));
});
