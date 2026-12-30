import type { Metadata } from "next";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { saleReturns } from "@/server/queries";
import { readListing } from "@/ui/listing";
import { ReturnList } from "@/ui/returns";

export const metadata: Metadata = { title: "Sale returns" };

export default async function Page({ searchParams }: PageProps<"/returns">) {
  const p = await searchParams;
  const data = await read(async (ctx) => {
    const f = readListing(p, ctx.today, false);
    return { ...f, ...(await saleReturns(ctx, f)), today: ctx.today, owner: isOwner(ctx) };
  });
  return <ReturnList kind="sale" {...data} />;
}
