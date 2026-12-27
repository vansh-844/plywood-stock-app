import type { Metadata } from "next";
import Link from "next/link";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { catalogue } from "@/server/queries";
import { Head } from "@/ui/bits";
import { StockList } from "./stock-list";

export const metadata: Metadata = { title: "Stock" };

export default async function Page({ searchParams }: PageProps<"/stock">) {
  const p = await searchParams;
  const { items, owner } = await read(async (ctx) => ({ items: await catalogue(ctx), owner: isOwner(ctx) }));
  return (
    <>
      <Head title="Stock"><Link className="btn" href="/stock/goods-in/new">Goods came in</Link>{owner && <Link className="btn" href="/stock/new">New item</Link>}</Head>
      <StockList items={items} startLow={p.low === "1"} owner={owner} />
    </>
  );
}
