import "server-only";
import { z } from "zod";
import { GST_RATES } from "@/lib/gst";
import { count as countText, sizeText } from "@/lib/labels";
import { inr } from "@/lib/money";
import { action, lockBusiness, log, type Ctx } from "../context";
import { UserError } from "../db";
import * as f from "../inputs";

const size = z.object({
  id: f.id.nullable().default(null),
  length: f.dim.nullable().default(null),
  width: f.dim.nullable().default(null),
  lowLevel: f.count.nullable().default(null),
  /** Only for a new size: what is on the shelf today */
  opening: f.count.default(0),
});
export const productInput = z.object({
  id: f.id.nullable().default(null),
  name: f.name,
  category: f.text(40).default(""), brand: f.text(40).default(""), grade: f.text(40).default(""),
  thicknessMm: z.number().positive().max(999).nullable().default(null),
  unit: z.enum(["sqft", "each"]),
  dimUnit: z.enum(["ft", "in"]).nullable().default(null),
  word: z.string().trim().min(1).max(20),
  uqc: z.string().regex(/^[A-Z]{3}$/).default("NOS"),
  allowFraction: z.boolean().default(false),
  rate: f.paise,
  gstBp: z.number().int().refine((n) => GST_RATES.includes(n), "Choose the GST rate"),
  hsn: z.string().trim().regex(/^(\d{4}|\d{6}|\d{8})?$/, "An HSN code has 4, 6 or 8 digits").default(""),
  sizes: z.array(size).min(1, "Add at least one size").max(60),
});
type Product = z.output<typeof productInput>;

/** Also used by the sheet upload. The caller holds the business lock. */
export async function writeProduct(ctx: Ctx, p: Product): Promise<string> {
  const { tx, businessId: business_id } = ctx;
  if (p.unit === "sqft") {
    if (!p.dimUnit) throw new UserError("Choose feet or inches");
    if (p.sizes.some((s) => !s.length || !s.width)) throw new UserError("Enter the length and width of every size");
  } else if (p.sizes.length !== 1 || p.sizes[0].length || p.sizes[0].width) throw new UserError("An item sold by piece has no sizes. Put the size in its name");
  if (new Set(p.sizes.map((s) => `${s.length}x${s.width}`)).size !== p.sizes.length) throw new UserError("The same size is there twice");
  if (!p.allowFraction && p.sizes.some((s) => !Number.isInteger(s.opening))) throw new UserError("Use a whole number for the count");

  const row = { name: p.name, category: p.category, brand: p.brand, grade: p.grade, thickness_mm: p.thicknessMm, word: p.word, uqc: p.uqc, allow_fraction: p.allowFraction, rate: p.rate, gst_bp: p.gstBp, hsn: p.hsn };
  let id = p.id;
  if (id) {
    const old = await tx.maybe("select * from products where id = $1", [id]);
    if (!old) throw new UserError("Item not found");
    if (old.unit !== p.unit || old.dim_unit !== p.dimUnit) throw new UserError("How an item is sold cannot change. Add a new item instead");
    const keys = Object.keys(row) as (keyof typeof row)[];
    await tx.many(`update products set ${keys.map((k, i) => `${k} = $${i + 2}`).join(", ")} where id = $1`, [id, ...keys.map((k) => row[k])]);
    const changed = keys.filter((k) => old[k] !== row[k]);
    if (changed.length)
      await log(ctx, "product", `Changed ${p.name}` + (old.rate !== p.rate ? `: price ${inr(old.rate)} to ${inr(p.rate)}` : ""),
        { id, link: `/stock/${id}`, detail: Object.fromEntries(changed.map((k) => [k, [old[k], row[k]]])) });
  } else {
    id = await tx.insert("products", { business_id, unit: p.unit, dim_unit: p.dimUnit, ...row });
    await log(ctx, "product", `Added ${p.name} at ${inr(p.rate)}`, { id, link: `/stock/${id}` });
  }
  const have = await tx.many("select * from stock_items where product_id = $1", [id]);
  for (const s of p.sizes) {
    // Reuses a size that was removed earlier, so its history stays in one place
    const old = have.find((h) => (s.id ? h.id === s.id : h.length === s.length && h.width === s.width));
    if (s.id && !old) throw new UserError("Size not found");
    let stock_item_id = old?.id as string;
    if (old) await tx.many("update stock_items set low_level = $2, active = true where id = $1", [old.id, s.lowLevel]);
    else stock_item_id = await tx.insert("stock_items", { business_id, product_id: id, length: s.length, width: s.width, low_level: s.lowLevel });
    if (!s.id && s.opening) await tx.insert("stock_movements", { business_id, stock_item_id, delta: s.opening, kind: "opening", user_id: ctx.user.id });
  }
  for (const h of have.filter((h) => h.active && !p.sizes.some((s) => s.id === h.id || (!s.id && s.length === h.length && s.width === h.width)))) {
    if (h.qty !== 0) throw new UserError(`${sizeText(h, p.dimUnit)} still has ${h.qty} in stock. Correct the count to 0 first`);
    await tx.many("update stock_items set active = false where id = $1", [h.id]);
  }
  return id;
}
export const saveProduct = action({
  input: productInput, owner: true,
  async run(ctx, p) {
    await lockBusiness(ctx);
    return { id: await writeProduct(ctx, p) };
  },
});
export const setProductActive = action({
  input: z.object({ id: f.id, active: z.boolean() }), owner: true,
  async run(ctx, { id, active }) {
    const p = await ctx.tx.maybe("update products set active = $2 where id = $1 returning name", [id, active]);
    if (!p) throw new UserError("Item not found");
    await log(ctx, "product", `${active ? "Brought back" : "Stopped selling"} ${p.name}`, { id, link: `/stock/${id}` });
  },
});

export const correctStock = action({
  input: z.object({ stockItemId: f.id, counted: f.count, reason: z.enum(["Broken", "Lost", "Miscounted", "Used in shop", "Other"]), note: f.text().default("") }),
  async run(ctx, i) {
    await lockBusiness(ctx);
    const s = await ctx.tx.maybe(
      "select s.*, p.name, p.dim_unit, p.word, p.allow_fraction from stock_items s join products p on p.id = s.product_id where s.id = $1", [i.stockItemId]);
    if (!s) throw new UserError("Item not found");
    if (!s.allow_fraction && !Number.isInteger(i.counted)) throw new UserError("Use a whole number for the count");
    if (i.reason === "Other" && !i.note) throw new UserError("Write a note to say why");
    const delta = Math.round((i.counted - s.qty) * 1000) / 1000;
    if (!delta) throw new UserError(`The count is already ${s.qty}`);
    const reason = i.note ? `${i.reason}. ${i.note}` : i.reason;
    await ctx.tx.insert("stock_movements", { business_id: ctx.businessId, stock_item_id: s.id, delta, kind: "correction", reason, user_id: ctx.user.id });
    await log(ctx, "stock", `Corrected ${[s.name, sizeText(s, s.dim_unit)].filter(Boolean).join(", ")} from ${s.qty} to ${countText(i.counted, s.word)}: ${reason}`,
      { id: s.product_id, link: `/stock/${s.product_id}` });
  },
});
