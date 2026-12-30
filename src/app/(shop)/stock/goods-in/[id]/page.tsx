import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fullDay } from "@/lib/dates";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { goodsInPage } from "@/server/queries";
import { Head, Note } from "@/ui/bits";
import { Icon } from "@/ui/icons";
import { GoodsLines } from "./goods-lines";

export const metadata: Metadata = { title: "Goods received" };

export default async function Page({ params }: PageProps<"/stock/goods-in/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { g, owner } = await read(async (ctx) => ({ g: await goodsInPage(ctx, id), owner: isOwner(ctx) }));
  if (!g) notFound();
  return (
    <div className="page max-w-[860px]">
      <Head title={`From ${g.supplier}`} sub={[fullDay(g.day), g.billNo && `their bill ${g.billNo}`, `entered by ${g.by}`].filter(Boolean).join(", ")} back="/stock/goods-in"><Link className="btn" href={`/suppliers/${g.supplierId}`}><Icon name="user" size={19} />Supplier</Link></Head>
      {g.status !== "ok" && <Note>Cancelled. {g.reason}</Note>}
      {g.note && <p className="tray">{g.note}</p>}
      <GoodsLines id={g.id} lines={g.lines} owner={owner} ok={g.status === "ok"} />
    </div>
  );
}
