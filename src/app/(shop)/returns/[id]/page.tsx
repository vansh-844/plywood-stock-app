import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fullDay } from "@/lib/dates";
import { count, sizeText } from "@/lib/labels";
import { inr, rupees } from "@/lib/money";
import { read } from "@/server/auth";
import { creditNote, shop } from "@/server/queries";
import { Head, Words } from "@/ui/bits";
import { Print, Send } from "@/ui/files";
import { goodsIcon, Icon, Pic } from "@/ui/icons";

export const metadata: Metadata = { title: "Sale return" };

export default async function Page({ params }: PageProps<"/returns/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { n, s } = await read(async (ctx) => ({ n: await creditNote(ctx, id), s: await shop(ctx) }));
  if (!n) notFound();
  const b = n.bill, url = `/api/files/return/${n.id}`, tax = n.cgst + n.sgst + n.igst;
  return (
    <div className="page max-w-[720px]">
      <Head title={`Sale return ${n.number}`} sub={`${fullDay(n.day)}, by ${n.by}`} back="/returns">
        <Print url={url} /><Send url={url} name={`Return ${n.number}`} phone={b.customerPhone || b.phone} text={`${s.name}: return ${n.number}, ${inr(n.total)}`} />
      </Head>
      <p className="text-[17px] font-medium">{b.customerId ? <Link className="font-bold underline decoration-edge underline-offset-4 hover:decoration-ink" href={`/customers/${b.customerId}`}>{b.name}</Link> : <b>{b.name || "Walk-in"}</b>}. {n.settle === "refund" ? "Money was given back." : "Taken off what they owe."}</p>
      <div className="list">
        {n.items.map((i) => {
          const l = b.lines.find((x) => x.id === i.billItemId)!;
          return <div key={i.billItemId} className="row"><Pic name={goodsIcon(l.word)} /><Words name={l.name} sub={[count(i.qty, l.word), sizeText(l, l.dimUnit), i.restock ? "back in stock" : "not put back in stock"].filter(Boolean).join(", ")} /><span className="num amount">{rupees(i.taxable, true)}</span></div>;
        })}
      </div>
      <dl className="panel totals">
        <dt>Items</dt><dd>{rupees(n.taxable, true)}</dd>
        {tax > 0 && <><dt>GST</dt><dd>{rupees(tax, true)}</dd></>}
        {n.roundOff !== 0 && <><dt className="text-muted">Rounding</dt><dd className="text-muted">{rupees(n.roundOff, true)}</dd></>}
        <dt className="sum">Total</dt><dd className="sum">{inr(n.total)}</dd>
      </dl>
      {n.reason && <p className="tray">{n.reason}</p>}
      <Link className="btn btn-big self-start" href={`/bills/${b.id}`}><Icon name="bill" />Open bill {b.number}</Link>
    </div>
  );
}
