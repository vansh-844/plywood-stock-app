import { randomUUID } from "node:crypto";
import pg from "pg";
import type { z } from "zod";
import { actions, type Actions } from "@/server/actions";
import { checkBooks } from "@/server/books";
import { loadUser, type User } from "@/server/context";
import { inBusiness, Tx } from "@/server/db";
import { runAction } from "@/server/run";
import { createBusiness } from "@/server/setup";

export const uuid = randomUUID;
let admin: pg.Pool;
/** Reads across businesses. Only tests and scripts can. */
export function asAdmin<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  admin ??= new pg.Pool({ connectionString: process.env.DATABASE_ADMIN_URL, max: 3 });
  return admin.connect().then(async (c) => {
    try { return await work(new Tx(c)); } finally { c.release(); }
  });
}
export const OWNER_PIN = "9876";

type Raw<K extends keyof Actions> = z.input<Actions[K]["input"]>;
type Bill = Omit<Raw<"saveBill">, "saleType"> & { saleType?: "retail" | "wholesale" };
/** Bills in the tests are retail unless they say otherwise. */
type In<K extends keyof Actions> = K extends "saveBill" ? Bill : K extends "askOwner" ? Omit<Raw<"askOwner">, "bill"> & { bill: Bill } : Raw<K>;
const fill = (name: string, i: unknown) => (name === "saveBill" ? { saleType: "retail", ...(i as object) } : name === "askOwner" ? { ...(i as object), bill: { saleType: "retail", ...(i as { bill: object }).bill } } : i);
type Out<K extends keyof Actions> = Awaited<ReturnType<Actions[K]["run"]>>;
export type Shop = Awaited<ReturnType<typeof openShop>>;

/** A small shop with an owner, a worker (prices down to 5% below normal), a few items and two customers. */
export async function openShop() {
  const { businessId, ownerId } = await asAdmin((tx) => createBusiness(tx, {
    name: "Test Ply", stateCode: "07", ownerName: "Dad", phone: String(6e9 + Math.floor(Math.random() * 3.9e9)), password: "password-1", pin: OWNER_PIN,
  }));
  const load = (id: string) => inBusiness(businessId, (tx) => loadUser(tx, id)) as Promise<User>;
  const owner = await load(ownerId);
  const as = (user: User) => <K extends keyof Actions>(name: K, input: In<K>) =>
    runAction(actions[name] as never, { businessId, user }, fill(name, input)) as Promise<Out<K>>;
  const o = as(owner);
  const { id: workerId } = await o("saveWorker", { name: "Suresh", pin: "1234", maxDiscountBp: 500, maxCreditPerBill: null });
  const db = <T>(sql: string, p: unknown[] = []) => inBusiness(businessId, (tx) => tx.many<T>(sql, p));

  const product = async (p: Partial<z.input<Actions["saveProduct"]["input"]>> & { opening?: number }) => {
    const { opening = 0, ...rest } = p;
    const { id } = await o("saveProduct", { name: "Item", unit: "each", word: "piece", rate: 10000, gstBp: 1800, sizes: [{ opening }], ...rest });
    return { id, items: (await db<{ id: string }>("select id from stock_items where product_id = $1 order by length desc nulls last", [id])).map((s) => s.id) };
  };
  const ply = await product({ name: "BWP ply 18 mm", unit: "sqft", dimUnit: "ft", word: "sheet", rate: 11000, hsn: "4412", sizes: [{ length: 8, width: 4, opening: 40, lowLevel: 10 }, { length: 7, width: 4, opening: 5 }] });
  const hinge = await product({ name: "SS hinge", rate: 4500, opening: 100, hsn: "8302" });
  const ramesh = (await o("saveCustomer", { name: "Ramesh", phone: "9810000012", creditLimit: 5000000, address: "Sector 14" })).id;
  const haryana = (await o("saveCustomer", { name: "Gurgaon Interiors", phone: "9810000013", creditLimit: 5000000, stateCode: "06", address: "Gurgaon" })).id;

  return {
    businessId, owner: o, worker: as(await load(workerId)), workerId, as, load, db, product, ply, hinge, ramesh, haryana,
    sheets: (qty: number, more = {}) => ({ productId: ply.id, stockItemId: ply.items[0], qty, rate: 11000, ...more }),
    hinges: (qty: number, more = {}) => ({ productId: hinge.id, stockItemId: hinge.items[0], qty, rate: 4500, ...more }),
    stock: async (id: string) => (await db<{ qty: number }>("select qty from stock_items where id = $1", [id]))[0].qty,
    /** What the shop owes a supplier */
    due: async (id: string) => (await db<{ balance: number }>("select balance from suppliers where id = $1", [id]))[0].balance,
    owes: async (id: string) => (await db<{ balance: number }>("select balance from customers where id = $1", [id]))[0].balance,
  };
}

/** Saves a bill that must go through. */
export async function sell(call: Shop["owner"], bill: Omit<Bill, "requestId"> & { requestId?: string }) {
  const r = await call("saveBill", { requestId: uuid(), ...bill });
  if (!r.saved) throw new Error("needs OK: " + r.needsOk!.join(" "));
  return r.saved;
}
export const booksAreRight = () => asAdmin(checkBooks);
