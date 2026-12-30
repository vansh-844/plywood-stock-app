import type { Metadata } from "next";
import { newLine, type DraftLine } from "@/lib/draft";
import { num, toInput } from "@/lib/money";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import * as q from "@/server/queries";
import { NewBill } from "./new-bill-loader";

export const metadata: Metadata = { title: "New bill" };
const isId = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/.test(s);

/** Also opened with ?customer=, ?item= (a size), ?copy= (a bill) or ?held= from other pages. */
export default async function Page({ searchParams }: PageProps<"/bills/new">) {
  const p = await searchParams;
  const data = await read(async (ctx) => {
    const items = await q.catalogue(ctx);
    const old = isId(p.copy) ? await q.bill(ctx, p.copy) : null;
    return {
      items, customers: await q.customers(ctx), drivers: await q.drivers(ctx), today: ctx.today, shop: await q.shop(ctx), held: await q.heldBills(ctx), owner: isOwner(ctx), user: { id: ctx.user.id, name: ctx.user.name }, businessId: ctx.businessId,
      copy: old && { ...copyLines(old, items), id: old.id, number: old.number, customerId: old.customerId, saleType: old.saleType },
    };
  });
  return <NewBill {...data} start={{ customer: isId(p.customer) ? p.customer : null, item: isId(p.item) ? p.item : null, held: isId(p.held) ? p.held : null }} />;
}

/** Same items and counts at today's prices. */
function copyLines(old: q.Bill, items: q.Item[]) {
  const lines: DraftLine[] = [], gone: string[] = [];
  for (const l of old.lines) {
    const item = items.find((i) => i.id === l.productId), size = item?.sizes.find((s) => s.id === l.stockItemId) ?? null;
    if (!item || (l.stockItemId && !size)) gone.push(l.name);
    else lines.push({ ...newLine(l.id, item, size, String(l.qty)), rate: toInput(item.rate), ...(l.cut && { cut: true, length: num(l.length!), width: num(l.width!), sheets: l.stockQty ? String(l.stockQty) : "" }) });
  }
  return { lines, gone };
}
