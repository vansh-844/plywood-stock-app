import type { Metadata } from "next";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { purchaseReturns } from "@/server/queries";
import { readListing } from "@/ui/listing";
import { ReturnList } from "@/ui/returns";

export const metadata: Metadata = { title: "Purchase returns" };

export default async function Page({ searchParams }: PageProps<"/purchase-returns">) {
  const p = await searchParams;
  const data = await read(async (ctx) => {
    const f = readListing(p, ctx.today, false);
    return { ...f, ...(await purchaseReturns(ctx, f)), today: ctx.today, owner: isOwner(ctx) };
  }, { owner: true });
  return <ReturnList kind="purchase" {...data} />;
}
