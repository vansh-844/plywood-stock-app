import "server-only";
import { z } from "zod";
import { parseTable, readCustomers, readProducts } from "@/lib/sheet";
import { action, lockBusiness, log } from "../context";
import { UserError } from "../db";
import { customerInput, writeCustomer } from "./people";
import { productInput, writeProduct } from "./stock";

/**
 * Opening products, stock and balances from a sheet. With save off it only checks.
 * Either every row is saved or none is. An item or customer that already exists is a mistake, not an update.
 */
export const importSheet = action({
  owner: true,
  input: z.object({ kind: z.enum(["products", "customers"]), text: z.string().max(3_000_000, "This file is too large"), save: z.boolean() }),
  async run(ctx, i) {
    const rows = parseTable(i.text);
    if (rows.length < 2) throw new UserError("There are no rows in this sheet");
    if (rows.length > 5001) throw new UserError("Upload at most 5,000 rows at a time");
    await lockBusiness(ctx);
    const problems: { row: number; text: string }[] = [];
    const issue = (row: number, e: z.ZodError) => problems.push({ row, text: e.issues[0].message });
    let done = 0, summary: string;

    if (i.kind === "products") {
      const got = readProducts(rows);
      problems.push(...got.problems);
      const taken = new Set((await ctx.tx.many("select lower(name) as n from products")).map((p) => p.n));
      const ready = got.items.flatMap((p) => {
        const r = productInput.safeParse(p.value);
        if (taken.has(p.value.name.toLowerCase())) problems.push({ row: p.row, text: `${p.value.name} is already on your list` });
        else if (!r.success) issue(p.row, r.error);
        else return [r.data];
        return [];
      });
      summary = `${got.items.length} items, ${got.items.reduce((a, p) => a + p.value.sizes.length, 0)} sizes`;
      if (i.save && !problems.length) for (const p of ready) (await writeProduct(ctx, p), done++);
    } else {
      const got = readCustomers(rows);
      problems.push(...got.problems);
      const taken = new Set((await ctx.tx.many("select lower(name) || '|' || phone as n from customers")).map((c) => c.n));
      const ready = got.items.flatMap((c) => {
        const r = customerInput.safeParse({ ...c.value, again: true });
        if (!r.success) issue(c.row, r.error);
        else {
          const key = `${r.data.name.toLowerCase()}|${r.data.phone}`;
          if (taken.has(key)) problems.push({ row: c.row, text: `${r.data.name} is already there with this phone number` });
          else if (r.data.openingDate && r.data.openingDate > ctx.today) problems.push({ row: c.row, text: "The date is in the future" });
          else return (taken.add(key), [r.data]);
        }
        return [];
      });
      const owed = ready.reduce((a, c) => a + (c.opening ?? 0), 0);
      summary = `${got.items.length} customers, dues of ₹${(owed / 100).toLocaleString("en-IN")}`;
      if (i.save && !problems.length) for (const c of ready) (await writeCustomer(ctx, c), done++);
    }
    if (done) await log(ctx, "import", `Uploaded a sheet: ${summary}`);
    problems.sort((a, b) => a.row - b.row);
    return { summary, saved: done, problems: problems.slice(0, 50), problemCount: problems.length };
  },
});
