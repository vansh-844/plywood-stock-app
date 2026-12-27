import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fullDay } from "@/lib/dates";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { goodsInPage } from "@/server/queries";
import { Head } from "@/ui/bits";
import { GoodsLines } from "./goods-lines";

export const metadata: Metadata = { title: "Goods received" };

export default async function Page({ params }: PageProps<"/stock/goods-in/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { g, owner } = await read(async (ctx) => ({ g: await goodsInPage(ctx, id), owner: isOwner(ctx) }));
  if (!g) notFound();
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <Head title={`From ${g.supplier}`} sub={[fullDay(g.day), g.billNo && `their bill ${g.billNo}`, `entered by ${g.by}`].filter(Boolean).join(", ")} back="/stock/goods-in"><Link className="link" href={`/suppliers/${g.supplierId}`}>Supplier</Link></Head>
      {g.status !== "ok" && <p className="warn">Cancelled. {g.reason}</p>}
      {g.note && <p className="card">{g.note}</p>}
      <GoodsLines id={g.id} lines={g.lines} owner={owner} ok={g.status === "ok"} />
    </div>
  );
}
