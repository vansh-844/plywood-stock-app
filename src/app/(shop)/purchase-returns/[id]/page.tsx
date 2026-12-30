import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fullDay } from "@/lib/dates";
import { count, sizeText } from "@/lib/labels";
import { inr, rupees } from "@/lib/money";
import { read } from "@/server/auth";
import { purchaseReturn } from "@/server/queries";
import { Head, Words } from "@/ui/bits";
import { goodsIcon, Icon, Pic } from "@/ui/icons";

export const metadata: Metadata = { title: "Purchase return" };

export default async function Page({ params }: PageProps<"/purchase-returns/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const n = await read((ctx) => purchaseReturn(ctx, id), { owner: true });
  if (!n) notFound();
  const p = n.purchase;
  return (
    <div className="page max-w-[720px]">
      <Head title={`Purchase return ${n.number}`} sub={`${fullDay(n.day)}, by ${n.by}`} back="/purchase-returns" />
      <p className="text-[17px] font-medium">Sent back to <Link className="font-bold underline decoration-edge underline-offset-4 hover:decoration-ink" href={`/suppliers/${p.supplierId}`}>{p.supplier}</Link>. {n.settle === "refund" ? "They gave the money back." : "Taken off what the shop owes them."}</p>
      <div className="list">
        {n.items.map((i) => {
          const l = p.lines.find((x) => x.id === i.itemId)!;
          return <div key={i.itemId} className="row"><Pic name={goodsIcon(l.word)} /><Words name={l.name} sub={[count(i.qty, l.word), sizeText(l, l.dimUnit)].filter(Boolean).join(", ")} /><span className="num amount">{rupees(i.taxable, true)}</span></div>;
        })}
      </div>
      <dl className="panel totals">
        <dt>Items</dt><dd>{rupees(n.taxable, true)}</dd>
        {n.gst > 0 && <><dt>GST</dt><dd>{rupees(n.gst, true)}</dd></>}
        {n.roundOff !== 0 && <><dt className="text-muted">Rounding</dt><dd className="text-muted">{rupees(n.roundOff, true)}</dd></>}
        <dt className="sum">Total</dt><dd className="sum">{inr(n.total)}</dd>
      </dl>
      {n.reason && <p className="tray">{n.reason}</p>}
      <Link className="btn btn-big self-start" href={`/purchases/${p.id}`}><Icon name="truck" />Open purchase {p.number}</Link>
    </div>
  );
}
