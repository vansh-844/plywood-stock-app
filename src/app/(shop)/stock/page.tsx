import type { Metadata } from "next";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { stockFacts, stockPart } from "@/server/queries";
import { StockHead } from "../heads";
import { StockList } from "./stock-list";

export const metadata: Metadata = { title: "Stock" };

export default async function Page({ searchParams }: PageProps<"/stock">) {
  const low = (await searchParams).low === "1";
  const { first, facts, owner } = await read(async (ctx) => ({ first: await stockPart(ctx, { low }), facts: await stockFacts(ctx), owner: isOwner(ctx) }));
  return <><StockHead owner={owner} /><StockList first={first} kinds={facts.kinds} lowCount={facts.low} startLow={low} owner={owner} /></>;
}
