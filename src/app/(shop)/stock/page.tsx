import type { Metadata } from "next";
import Link from "next/link";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { catalogue } from "@/server/queries";
import { Head } from "@/ui/bits";
import { Icon } from "@/ui/icons";
import { StockList } from "./stock-list";

export const metadata: Metadata = { title: "Stock" };

export default async function Page({ searchParams }: PageProps<"/stock">) {
  const p = await searchParams;
  const { items, owner } = await read(async (ctx) => ({ items: await catalogue(ctx), owner: isOwner(ctx) }));
  return (
    <>
      <Head title="Stock">{owner && <Link className="btn btn-big" href="/stock/new"><Icon name="plus" size={19} />New item</Link>}<Link className="btn btn-main" href="/stock/goods-in/new"><Icon name="truck" />Goods came in</Link></Head>
      <StockList items={items} startLow={p.low === "1"} owner={owner} />
    </>
  );
}
