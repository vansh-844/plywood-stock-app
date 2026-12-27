import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fullDay, showDay, showTime } from "@/lib/dates";
import { STATES } from "@/lib/gst";
import { count, METHOD_NAME, rateUnit, sizeText } from "@/lib/labels";
import { sqft } from "@/lib/bill-math";
import { inr, num, rupees } from "@/lib/money";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { bill, shop } from "@/server/queries";
import { Head } from "@/ui/bits";
import { Print, Send } from "@/ui/files";
import { CancelBill } from "./cancel-bill";

export const metadata: Metadata = { title: "Bill" };

export default async function Page({ params }: PageProps<"/bills/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { b, s, day, needPin } = await read(async (ctx) => {
    const b = await bill(ctx, id);
    return { b, s: await shop(ctx), day: ctx.today, needPin: !!b && !isOwner(ctx) && (b.createdBy !== ctx.user.id || b.day !== ctx.today) };
  });
  if (!b) notFound();
  const ok = b.status === "ok", url = `/api/files/bill/${b.id}`, left = b.lines.some((l) => l.qty - l.back > 1e-9);
  const atSale = b.payments.filter((p) => p.atSale), later = b.payments.filter((p) => !p.atSale && !p.creditNoteId);
  return (
    <>
      <Head title={`Bill ${b.number}`} sub={`${fullDay(b.day)}, by ${b.by}`} back="/bills">
        <Print url={url} /><Send url={url} name={`Bill ${b.number}`} phone={b.customerPhone || b.phone} text={`${s.name}: bill ${b.number}, ${inr(b.total)}`} />
      </Head>
      {!ok && <p className="warn">Cancelled by {b.cancelledBy} on {showTime(b.cancelledAt!)}. {b.cancelReason}</p>}
      {b.approvedBy && <p className="hint">OK given by {b.approvedBy}. {b.approvedFor}</p>}
      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <div className="card">
            <p className="font-semibold">{b.customerId ? <Link className="link min-h-0" href={`/customers/${b.customerId}`}>{b.name}</Link> : b.name || "Walk-in"}</p>
            <p className="hint">{[b.phone, b.address, b.gstin && `GST ${b.gstin}`, b.interState && `Place of supply ${STATES[b.placeState]}`].filter(Boolean).join(", ")}</p>
          </div>
          <div className="list">
            {b.lines.map((l) => (
              <div key={l.id} className="row items-start">
                <div className="min-w-0 flex-1">
                  <Link className="font-medium hover:underline" href={`/stock/${l.productId}`}>{l.name}</Link>
                  <p className="hint">{[count(l.qty, l.word), sizeText(l, l.dimUnit), l.unit === "sqft" && `${num(sqft(l))} sq ft`].filter(Boolean).join(", ")} at {inr(l.rate)} per {rateUnit(l.unit, l.word)}</p>
                  {(l.cut || l.discount > 0) && <p className="hint">{[l.cut && (l.stockQty ? `Cut from ${count(l.stockQty, l.word)}` : "Made to order"), l.discount > 0 && `${inr(l.discount)} off`].filter(Boolean).join(", ")}</p>}
                  {l.back > 0 && <span className="tag tag-warn mt-1">{count(l.back, l.word)} came back</span>}
                </div>
                <span className="num font-medium">{rupees(l.gross - l.discount, true)}</span>
              </div>
            ))}
          </div>
          {b.note && <p className="card">{b.note}</p>}
        </div>
        <div className="space-y-4">
          <dl className="card grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 tabular-nums [&>dd]:text-right">
            <dt>Items</dt><dd>{rupees(b.gross - b.lineDiscount, true)}</dd>
            {b.billDiscount > 0 && <><dt>Discount</dt><dd>-{rupees(b.billDiscount, true)}</dd></>}
            {b.interState ? <><dt>IGST</dt><dd>{rupees(b.igst, true)}</dd></> : <><dt>CGST</dt><dd>{rupees(b.cgst, true)}</dd><dt>SGST</dt><dd>{rupees(b.sgst, true)}</dd></>}
            {b.roundOff !== 0 && <><dt>Rounding</dt><dd>{rupees(b.roundOff, true)}</dd></>}
            <dt className="text-xl font-semibold">Total</dt><dd className="text-xl font-semibold">{inr(b.total)}</dd>
            {atSale.map((p) => <div key={p.id} className="contents"><dt className="text-muted">{METHOD_NAME[p.method]}{p.note && `, ${p.note}`}</dt><dd className={`text-right ${p.status === "cancelled" ? "line-through" : ""}`}>{inr(p.amount)}</dd></div>)}
            {b.credit > 0 && <><dt className="font-semibold">On credit</dt><dd className="font-semibold">{inr(b.credit)}</dd></>}
          </dl>
          {later.length > 0 && (
            <div className="card"><h2 className="mb-1">Paid for this bill later</h2>
              {later.map((p) => <p key={p.id} className="flex justify-between gap-3"><span className="text-muted">{showDay(p.day)}, {METHOD_NAME[p.method]}{p.status === "cancelled" && ", cancelled"}</span><span className="num">{inr(p.amount)}</span></p>)}
            </div>
          )}
          {b.returns.map((r) => (
            <div key={r.id} className="card flex flex-wrap items-center gap-2">
              <div className="flex-1"><p className="font-semibold">Return {r.number}, {inr(r.total)}</p><p className="hint">{showDay(r.day)}, by {r.by}. {r.settle === "refund" ? "Money given back" : "Taken off what they owe"}</p></div>
              <Print className="btn btn-small" url={`/api/files/return/${r.id}`} />
            </div>
          ))}
          <div className="grid gap-3">
            {ok && left && <Link className="btn" href={`/bills/${b.id}/return`}>Return items</Link>}
            <Link className="btn" href={`/?copy=${b.id}`}>Make a new bill like this</Link>
            {ok && !b.returns.length && b.day.slice(0, 7) === day.slice(0, 7) && <CancelBill bill={{ id: b.id, number: b.number, total: b.total, paid: atSale.reduce((a, p) => a + p.amount, 0), name: b.customerId ? b.name : null, credit: b.credit }} askPin={needPin} />}
            {ok && b.day.slice(0, 7) !== day.slice(0, 7) && <p className="hint">This bill is from an earlier month, so its tax may already be reported. It cannot be cancelled now. Return the items instead.</p>}
          </div>
        </div>
      </div>
      <p className="hint">Saved {showTime(b.at)}</p>
    </>
  );
}
