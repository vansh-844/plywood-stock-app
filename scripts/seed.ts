/**
 * Fills a database with a made-up shop to try the app and for the browser tests.
 *   npm run db:seed
 * Super admin (/admin): phone 9000000000, password demo-admin-1234.
 * Owner: phone 9000000001, password demo-1234, PIN 9999. Workers: Suresh 1234, Mohan 5678.
 */
import { randomUUID } from "node:crypto";
import pg from "pg";
import type { z } from "zod";
import { addDays, today } from "@/lib/dates";
import { actions, type Actions } from "@/server/actions";
import { loadUser, makeCtx } from "@/server/context";
import { closePool, inBusiness, Tx } from "@/server/db";
import { createBusiness, saveAdmin } from "@/server/setup";

export const DEMO_ADMIN = { name: "Asha", phone: "9000000000", password: "demo-admin-1234" };
export const DEMO = { phone: "9000000001", password: "demo-1234", pin: "9999" };
type Out<K extends keyof Actions> = Awaited<ReturnType<Actions[K]["run"]>>;

export async function seed(adminUrl: string, phone = DEMO.phone) {
  const host = new URL(adminUrl).hostname;
  if (!["localhost", "127.0.0.1", "db", "postgres"].includes(host)) throw new Error(`Demo data is only for a database on this computer, not ${host}`);
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  if ((await admin.query("select 1 from users where phone = $1", [phone])).rowCount) return void (await admin.end(), console.log("The demo shop is already there"));
  await saveAdmin(new Tx(admin as never), DEMO_ADMIN);
  const { businessId, ownerId } = await createBusiness(new Tx(admin as never), { name: "Demo Ply and Hardware", stateCode: "07", ownerName: "Malik ji", ...DEMO, phone });
  await admin.end();

  const act = async <K extends keyof Actions>(name: K, input: z.input<Actions[K]["input"]>, more: { user?: string; daysAgo?: number } = {}) =>
    inBusiness(businessId, async (tx) => {
      const ctx = { ...makeCtx(tx, businessId, (await loadUser(tx, more.user ?? ownerId))!), today: addDays(today(), -(more.daysAgo ?? 0)) };
      return (await actions[name].run(ctx, actions[name].input.parse(input) as never)) as Out<K>;
    });
  await act("saveShop", { name: "Demo Ply and Hardware", address: "Shop 12, Timber Market, New Delhi 110015", phone: "9000000001", gstin: "07AAPFU0939F1ZX", stateCode: "07", billFooter: "Goods are taken back within 7 days with this bill.", defaultCreditLimit: 25_000_00, billPrefix: "", approvalPhone: "9000000001" });
  const suresh = (await act("saveWorker", { name: "Suresh", pin: "1234", maxDiscountBp: 500, maxCreditPerBill: null })).id;
  await act("saveWorker", { name: "Mohan", pin: "5678", maxDiscountBp: 200, maxCreditPerBill: 10_000_00 });

  const items: Record<string, { id: string; sizes: string[]; rate: number }> = {};
  const add = async (key: string, p: z.input<Actions["saveProduct"]["input"]>) => {
    const { id } = await act("saveProduct", p);
    items[key] = { id, rate: p.rate, sizes: (await inBusiness(businessId, (tx) => tx.many("select id from stock_items where product_id = $1 order by length desc nulls last, width desc", [id]))).map((s) => s.id) };
  };
  const ft = (length: number, width: number, opening: number, lowLevel: number | null = null) => ({ length, width, opening, lowLevel });
  const board = { unit: "sqft" as const, dimUnit: "ft" as const, word: "sheet", gstBp: 1800, hsn: "4412" };
  await add("bwp18", { ...board, name: "BWP ply 18 mm", category: "Plywood", brand: "Century", grade: "BWP", thicknessMm: 18, rate: 110_00, sizes: [ft(8, 4, 40, 10), ft(7, 4, 12, 5), ft(6, 3, 8)] });
  await add("bwp12", { ...board, name: "BWP ply 12 mm", category: "Plywood", brand: "Century", grade: "BWP", thicknessMm: 12, rate: 82_00, sizes: [ft(8, 4, 26, 10), ft(7, 4, 4, 5)] });
  await add("mr18", { ...board, name: "MR ply 18 mm", category: "Plywood", brand: "Greenply", grade: "MR", thicknessMm: 18, rate: 78_00, sizes: [ft(8, 4, 55, 10)] });
  await add("mr6", { ...board, name: "MR ply 6 mm", category: "Plywood", brand: "Greenply", grade: "MR", thicknessMm: 6, rate: 41_00, sizes: [ft(8, 4, 3, 10)] });
  await add("block", { ...board, name: "Blockboard 19 mm", category: "Plywood", brand: "Kitply", grade: "Pine", thicknessMm: 19, rate: 95_00, sizes: [ft(8, 4, 18, 6)] });
  await add("lam", { ...board, name: "Laminate 1 mm walnut", category: "Laminate", brand: "Merino", grade: "", thicknessMm: 1, rate: 52_00, hsn: "4823", sizes: [ft(8, 4, 30, 8)] });
  await add("door", { ...board, name: "Flush door 32 mm", word: "door", dimUnit: "in", category: "Doors", brand: "", grade: "Pine", thicknessMm: 32, rate: 145_00, hsn: "4418", sizes: [ft(84, 36, 11, 3), ft(81, 32, 6, 3)] });
  const each = (word: string, uqc: string, opening: number, lowLevel: number | null) => ({ unit: "each" as const, word, uqc, gstBp: 1800, sizes: [{ opening, lowLevel }] });
  await add("hinge", { ...each("piece", "NOS", 160, 50), name: "SS hinge 4 inch", category: "Hardware", brand: "Hettich", rate: 45_00, hsn: "8302" });
  await add("lock", { ...each("piece", "NOS", 14, 5), name: "Mortise lock set", category: "Hardware", brand: "Godrej", rate: 1450_00, hsn: "8301" });
  await add("nails", { ...each("kg", "KGS", 25.5, 5), allowFraction: true, name: "Nails 2 inch", category: "Hardware", rate: 95_00, hsn: "7317" });
  await add("glue", { ...each("tub", "NOS", 9, 4), name: "Fevicol SH 5 kg", category: "Adhesive", brand: "Pidilite", rate: 1120_00, hsn: "3506" });

  const person = async (name: string, phone: string, limit: number, more = {}) => (await act("saveCustomer", { name, phone, creditLimit: limit, ...more })).id;
  const ramesh = await person("Ramesh Contractor", "9810000012", 50_000_00, { address: "House 14, Sector 14, Dwarka", opening: 18_577_00, openingDate: addDays(today(), -75) });
  const sunita = await person("Sunita Interiors", "9810000027", 1_00_000_00, { address: "Rajouri Garden", gstin: "07AAPFU0939F1ZX" });
  const imran = await person("Imran Furniture Works", "9810000035", 30_000_00, { address: "Kirti Nagar" });
  await person("Gupta Builders", "9810000041", 75_000_00, { address: "Gurgaon", stateCode: "06" });
  await person("Ramesh Kumar", "9810000058", 10_000_00);

  const line = (key: string, size: number, qty: number) => ({ productId: items[key].id, stockItemId: items[key].sizes[size], qty, rate: items[key].rate });
  const bill = (daysAgo: number, customerId: string | null, lines: ReturnType<typeof line>[], payments: { method: "cash" | "upi"; amount: number }[], more = {}) =>
    act("saveBill", { requestId: randomUUID(), saleType: customerId ? "wholesale" : "retail", customerId, lines, payments, ...more }, { user: suresh, daysAgo });
  const raju = (await act("saveDriver", { name: "Raju", phone: "9810000099", vehicle: "DL1LX4521" })).id;
  await act("saveDriver", { id: raju, name: "Raju", phone: "9810000099", vehicle: "HR55A7788" });
  await bill(45, imran, [line("mr18", 0, 4), line("hinge", 0, 8)], []);
  await bill(12, sunita, [line("lam", 0, 6)], [{ method: "upi", amount: 5_000_00 }], { note: "Matt finish", delivery: { date: addDays(today(), -11), at: "Site 4, Rajouri Garden", driverId: raju, vehicle: "DL1LX4521" } });
  await bill(0, null, [line("hinge", 0, 6), line("nails", 0, 2)], [{ method: "cash", amount: 1_000_00 }]);
  await act("savePayments", { requestId: randomUUID(), direction: "in", lines: [{ customerId: ramesh, amount: 5_000_00, method: "cash", paidOn: today(), note: "Rest after Diwali" }] });
  const timber = (await act("saveSupplier", { name: "Yamuna Timber Traders", phone: "9810000090" })).id;
  await act("savePurchase", { requestId: randomUUID(), supplierId: timber, supplierBillNo: "YT-881", receivedOn: addDays(today(), -3), gst: { mode: "percent", value: 1800 }, items: [{ stockItemId: items.bwp18.sizes[0], qty: 10, cost: 2750_00 }, { stockItemId: items.block.sizes[0], qty: 5 }] });
  console.log(`Demo shop ready. Owner: phone ${phone}, password ${DEMO.password}, PIN ${DEMO.pin}`);
}

if (process.argv[1]?.endsWith("seed.ts")) {
  if (!process.env.DATABASE_ADMIN_URL) throw new Error("Set DATABASE_ADMIN_URL");
  seed(process.env.DATABASE_ADMIN_URL).finally(closePool);
}
