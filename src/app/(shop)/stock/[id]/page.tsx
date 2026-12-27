import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { showTime } from "@/lib/dates";
import { count, rateUnit, sizeText } from "@/lib/labels";
import { inr, num } from "@/lib/money";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { product, type Movement } from "@/server/queries";
import { Empty, Head } from "@/ui/bits";
import { CorrectStock, StopSelling } from "./item-actions";

export const metadata: Metadata = { title: "Item" };
const WHAT: Record<string, string> = { opening: "First-day stock", sale: "Sold", sale_cancel: "Bill cancelled", return: "Came back", correction: "Count corrected", goods_in: "Goods came in", goods_in_cancel: "Goods in cancelled" };

export default async function Page({ params }: PageProps<"/stock/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { p, owner } = await read(async (ctx) => ({ p: await product(ctx, id), owner: isOwner(ctx) }));
  if (!p) notFound();
  const link = (m: Movement) => (m.billId ? `/bills/${m.billId}` : m.purchaseId ? `/stock/goods-in/${m.purchaseId}` : null);
  return (
    <>
      <Head title={p.name} sub={[p.category, p.brand, p.grade].filter(Boolean).join(", ")} back="/stock">
        {owner && <><StopSelling id={id} active={p.active} name={p.name} /><Link className="btn" href={`/stock/${id}/edit`}>Change</Link></>}
      </Head>
      {!p.active && <p className="warn">No longer sold. It does not show on new bills.</p>}
      <div className="grid items-start gap-4 md:grid-cols-[380px_minmax(0,1fr)]">
        <div className="space-y-4">
          <div className="card">
            <p className="text-2xl font-semibold">{inr(p.rate)}<span className="text-[17px] font-normal text-muted"> per {rateUnit(p.unit, p.word)}, before {p.gstBp / 100}% GST</span></p>
            <p className="hint">{p.hsn ? `HSN ${p.hsn}` : owner ? "No HSN code yet. The bill needs one" : ""}</p>
            {p.lastCost !== null && <p className="hint">Last cost {inr(p.lastCost)} per {p.word}</p>}
          </div>
          <div className="list">
            {p.sizes.map((s) => (
              <div key={s.id} className="row flex-wrap">
                <span className="flex-1"><span className="block text-lg font-semibold">{count(s.qty, p.word)}</span><span className="hint block">{[sizeText(s, p.dimUnit), s.low !== null && `low at ${num(s.low)}`].filter(Boolean).join(", ")}</span>{s.low !== null && s.qty <= s.low && <span className="tag tag-warn">Running low</span>}</span>
                <CorrectStock id={s.id} name={[p.name, sizeText(s, p.dimUnit)].filter(Boolean).join(", ")} qty={s.qty} word={p.word} />
                {p.active && <Link className="btn btn-small" href={`/?item=${s.id}`}>Sell</Link>}
              </div>
            ))}
          </div>
        </div>
        <section aria-label="Stock history"><h2 className="mb-2">Stock history</h2>
          {p.moves.length ? (
            <div className="list">
              {p.moves.map((m) => {
                const l = link(m), text = `${WHAT[m.kind] ?? m.kind}${m.billNumber ? `, bill ${m.billNumber}` : ""}`;
                return (
                  <div key={m.seq} className="row">
                    <span className="flex-1">{l ? <Link className="font-medium text-blue underline underline-offset-2" href={l}>{text}</Link> : <span className="font-medium">{text}</span>}
                      <span className="hint block">{[sizeText(m, p.dimUnit), showTime(m.at), `by ${m.by}`, m.reason].filter(Boolean).join(", ")}</span></span>
                    <span className="text-right"><span className={`num block font-semibold ${m.delta > 0 ? "text-good-ink" : ""}`}>{m.delta > 0 ? "+" : "−"}{num(Math.abs(m.delta))}</span><span className="hint">{num(m.after)} left</span></span>
                  </div>
                );
              })}
            </div>
          ) : <Empty>Nothing yet</Empty>}
        </section>
      </div>
    </>
  );
}
