import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { showTime } from "@/lib/dates";
import { count, rateUnit, sizeText } from "@/lib/labels";
import { inr, num } from "@/lib/money";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { product, type Movement } from "@/server/queries";
import { Empty, H2, Head, Note, Words } from "@/ui/bits";
import { goodsIcon, Icon, Pic, type IconName } from "@/ui/icons";
import { CorrectStock, StopSelling } from "./item-actions";

export const metadata: Metadata = { title: "Item" };
const WHAT: Record<string, string> = { opening: "First-day stock", sale: "Sold", sale_cancel: "Bill cancelled", return: "Came back", correction: "Count corrected", goods_in: "Purchase", goods_in_cancel: "Purchase cancelled", purchase_return: "Sent back to the supplier" };
const PICS: Record<string, IconName> = { sale: "bill", sale_cancel: "bill", return: "ret", correction: "edit", goods_in: "truck", goods_in_cancel: "truck", purchase_return: "truck" };

export default async function Page({ params }: PageProps<"/stock/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { p, owner } = await read(async (ctx) => ({ p: await product(ctx, id), owner: isOwner(ctx) }));
  if (!p) notFound();
  const link = (m: Movement) => (m.returnId ? `/returns/${m.returnId}` : m.purchaseReturnId ? (owner ? `/purchase-returns/${m.purchaseReturnId}` : null) : m.billId ? `/bills/${m.billId}` : m.purchaseId ? `/purchases/${m.purchaseId}` : null);
  return (
    <>
      <Head title={p.name} sub={[p.category, p.brand, p.grade].filter(Boolean).join(", ")} back="/stock">
        {owner && <><StopSelling id={id} active={p.active} name={p.name} /><Link className="btn" href={`/stock/${id}/edit`}><Icon name="edit" size={19} />Change</Link></>}
      </Head>
      {!p.active && <Note>No longer sold. It does not show on new bills.</Note>}
      <div className="grid items-start gap-x-9 gap-y-4 lg:grid-cols-[380px_minmax(0,1fr)]">
        <div className="space-y-3">
          <div className="panel">
            <div className="flex items-center gap-3.5">
              <Pic name={goodsIcon(p.word)} size={56} />
              <div className="min-w-0"><p className="text-[30px] leading-[1.1] font-bold tracking-[-0.03em]">{inr(p.rate)}<span className="text-base font-medium tracking-normal text-muted"> per {rateUnit(p.unit, p.word)}</span></p><p className="mt-1 text-[15px] text-muted">before {p.gstBp / 100}% GST</p></div>
            </div>
            <div className="mt-3.5 flex flex-wrap gap-x-7 gap-y-1 text-[15px] empty:hidden">
              {p.hsn ? <span><span className="text-muted">HSN</span> <b>{p.hsn}</b></span> : owner && <span className="text-muted">No HSN code yet. The bill needs one</span>}
              {p.lastCost !== null && <span><span className="text-muted">Last cost</span> <b>{inr(p.lastCost)} per {p.word}</b></span>}
            </div>
          </div>
          <div className="list">
            {p.sizes.map((s) => (
              <div key={s.id} className="row">
                <Words name={<span className="text-lg">{count(s.qty, p.word)}</span>} sub={[sizeText(s, p.dimUnit), s.low !== null && `low at ${num(s.low)}`].filter(Boolean).join(", ")} tags={s.low !== null && s.qty <= s.low && <span className="tag tag-warn">Running low</span>} />
                <CorrectStock id={s.id} name={[p.name, sizeText(s, p.dimUnit)].filter(Boolean).join(", ")} qty={s.qty} word={p.word} />
                {p.active && <Link className="btn btn-line" href={`/bills/new?item=${s.id}`}>Sell</Link>}
              </div>
            ))}
          </div>
        </div>
        <section aria-label="Stock history"><H2>Stock history</H2>
          {p.moves.length ? (
            <div className="list">
              {p.moves.map((m) => {
                const l = link(m), text = `${WHAT[m.kind] ?? m.kind}${m.billNumber ? `, bill ${m.billNumber}` : m.purchaseNumber ? ` ${m.purchaseNumber}` : ""}`;
                return (
                  <div key={m.seq} className="row">
                    <Pic name={PICS[m.kind] ?? "stock"} good={m.delta > 0} />
                    <Words name={l ? <Link className="underline decoration-edge underline-offset-4 hover:decoration-ink" href={l}>{text}</Link> : text} sub={[sizeText(m, p.dimUnit), showTime(m.at), `by ${m.by}`, m.reason].filter(Boolean).join(", ")} />
                    <span className="text-right"><span className={`num amount block ${m.delta > 0 ? "text-good-ink" : ""}`}>{m.delta > 0 ? "+" : "−"}{num(Math.abs(m.delta))}</span><span className="hint whitespace-nowrap">{num(m.after)} left</span></span>
                  </div>
                );
              })}
            </div>
          ) : <Empty icon="clock">Nothing yet</Empty>}
        </section>
      </div>
    </>
  );
}
