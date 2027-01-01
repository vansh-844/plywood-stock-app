import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { fullDay, showDay, showTime } from "@/lib/dates";
import { STATES } from "@/lib/gst";
import { count, METHOD_NAME, rateUnit, sizeText } from "@/lib/labels";
import { sqft } from "@/lib/bill-math";
import { inr, num, rupees } from "@/lib/money";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { bill, drivers, shop } from "@/server/queries";
import { H2, Head, Note, SaleTag } from "@/ui/bits";
import { Print, Send } from "@/ui/files";
import { Avatar, goodsIcon, Icon, Pic } from "@/ui/icons";
import { CancelBill } from "./cancel-bill";
import { Delivery } from "./delivery";

export const metadata: Metadata = { title: "Bill" };

const side = (n: number) => (n < 0 ? `${inr(-n)} advance` : inr(n));

export default async function Page({ params }: PageProps<"/bills/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { b, s, cars, day, needPin } = await read(async (ctx) => {
    const b = await bill(ctx, id);
    return { b, s: await shop(ctx), cars: await drivers(ctx), day: ctx.today, needPin: !!b && !isOwner(ctx) && (b.createdBy !== ctx.user.id || b.day !== ctx.today) };
  });
  if (!b) notFound();
  const ok = b.status === "ok", url = `/api/files/bill/${b.id}`, left = b.lines.some((l) => l.qty - l.back > 1e-9);
  const atSale = b.payments.filter((p) => p.atSale), later = b.payments.filter((p) => !p.atSale && !p.creditNoteId);
  return (
    <>
      <Head title={`Bill ${b.number}`} sub={`${fullDay(b.day)}, by ${b.by}`} back="/sales">
        <Print url={url}>Print with rate</Print><Print url={`${url}?rate=no`}>Print without rate</Print><Send url={url} name={`Bill ${b.number}`} phone={b.customerPhone || b.phone} text={`${s.name}: bill ${b.number}, ${inr(b.total)}`} />
      </Head>
      {!ok && <Note>Cancelled by {b.cancelledBy} on {showTime(b.cancelledAt!)}. {b.cancelReason}</Note>}
      <div className="grid items-start gap-x-8 gap-y-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <div className="flex items-center gap-3.5">
            <Avatar name={b.name || "Walk-in"} size={48} />
            <div className="min-w-0">
              <p className="text-[17.5px] leading-snug font-bold break-words">{b.customerId ? <Link className="underline underline-offset-4 decoration-edge hover:decoration-ink" href={`/customers/${b.customerId}`}>{b.name}</Link> : b.name || "Walk-in"}</p>
              <p className="hint">{[b.phone, b.address, b.gstin && `GST ${b.gstin}`, b.interState && `Place of supply ${STATES[b.placeState]}`].filter(Boolean).join(", ")}</p>
            </div>
            {b.saleType && <span className="ml-auto self-start"><SaleTag type={b.saleType} /></span>}
          </div>
          {b.approvedBy && <p className="hint text-[15px]">OK given by {b.approvedBy}. {b.approvedFor}</p>}
          <div className="list">
            {b.lines.map((l) => (
              <div key={l.id} className="row">
                <Pic name={goodsIcon(l.word)} />
                <div className="min-w-0 flex-1">
                  <Link className="name hover:underline" href={`/stock/${l.productId}`}>{l.name}</Link>
                  <p className="hint mt-0.5">{[count(l.qty, l.word), sizeText(l, l.dimUnit), l.unit === "sqft" && `${num(sqft(l))} sq ft`].filter(Boolean).join(", ")} at {inr(l.rate)} per {rateUnit(l.unit, l.word)}</p>
                  {(l.cut || l.discount > 0) && <p className="hint">{[l.cut && (l.stockQty ? `Cut from ${count(l.stockQty, l.word)}` : "Made to order"), l.discount > 0 && `${inr(l.discount)} off`].filter(Boolean).join(", ")}</p>}
                  {l.back > 0 && <span className="tag tag-warn mt-1.5">{count(l.back, l.word)} came back</span>}
                </div>
                <span className="num amount">{rupees(l.gross - l.discount, true)}</span>
              </div>
            ))}
          </div>
          {b.note && <section aria-label="Remarks"><H2>Remarks</H2><p className="tray mt-1">{b.note}</p></section>}
          <Delivery billId={b.id} ok={ok} drivers={cars} name={b.driverName} phone={b.driverPhone} start={{ date: b.deliveryDate ?? "", at: b.deliveryAt, driverId: b.driverId, vehicle: b.vehicle }} />
        </div>
        <div className="space-y-4">
          <dl className="panel totals">
            <dt>Items</dt><dd>{rupees(b.gross - b.lineDiscount, true)}</dd>
            {b.billDiscount > 0 && <><dt>Discount</dt><dd>−{rupees(b.billDiscount, true)}</dd></>}
            {b.gstMode === "none" ? <><dt className="text-muted">GST</dt><dd className="text-muted">Not added</dd></> : b.interState ? <><dt>IGST</dt><dd>{rupees(b.igst, true)}</dd></> : <><dt>CGST</dt><dd>{rupees(b.cgst, true)}</dd><dt>SGST</dt><dd>{rupees(b.sgst, true)}</dd></>}
            {b.freight > 0 && <><dt>Freight</dt><dd>{rupees(b.freight, true)}</dd></>}
            {b.otherCharge > 0 && <><dt className="break-words">{b.otherChargeFor}</dt><dd>{rupees(b.otherCharge, true)}</dd></>}
            {b.roundOff !== 0 && <><dt className="text-muted">Rounding</dt><dd className="text-muted">{rupees(b.roundOff, true)}</dd></>}
            <dt className="sum">Total</dt><dd className="sum">{inr(b.total)}</dd>
            {atSale.map((p) => <Fragment key={p.id}><dt className="text-muted">{METHOD_NAME[p.method]}{p.note && `, ${p.note}`}</dt><dd className={`text-muted ${p.status === "cancelled" ? "line-through" : ""}`}>{inr(p.amount)}</dd></Fragment>)}
            {b.direct.map((p) => <Fragment key={p.id}><dt className="text-muted">Paid to {p.supplier}{p.note && `, ${p.note}`}</dt><dd className={`text-muted ${p.status === "cancelled" ? "line-through" : ""}`}>{inr(p.amount)}</dd></Fragment>)}
            {b.credit > 0 && <><dt className="font-bold">On credit</dt><dd className="font-bold!">{inr(b.credit)}</dd></>}
          </dl>
          {ok && b.balanceBefore !== null && (b.balanceBefore !== 0 || b.credit > 0) && (
            <section aria-label="Balance printed on the bill"><H2>Balance on this bill</H2>
              <dl className="tray totals mt-1">
                <dt>Before this bill</dt><dd>{side(b.balanceBefore)}</dd>
                <dt className="font-bold">After it</dt><dd className="font-bold!">{side(b.balanceBefore + b.credit)}</dd>
                <dt className="text-muted">Last payment</dt><dd className="text-muted">{b.lastPaid ? `${inr(b.lastPaid)}, ${showDay(b.lastPaidOn!)}` : "None yet"}</dd>
              </dl>
              <p className="hint mt-1.5">As it was when the bill was saved</p>
            </section>
          )}
          {later.length > 0 && (
            <div><H2>Paid for this bill later</H2>
              <div className="list">{later.map((p) => <p key={p.id} className="row justify-between"><span className="font-medium">{showDay(p.day)}, {METHOD_NAME[p.method]}{p.status === "cancelled" && ", cancelled"}</span><span className={`num amount ${p.status === "cancelled" ? "line-through" : ""}`}>{inr(p.amount)}</span></p>)}</div>
            </div>
          )}
          {b.returns.map((r) => (
            <div key={r.id} className="box flex items-center gap-3 p-3.5">
              <Pic name="ret" />
              <div className="min-w-0 flex-1"><p className="leading-snug font-bold"><Link className="underline decoration-edge underline-offset-4 hover:decoration-ink" href={`/returns/${r.id}`}>Sale return {r.number}</Link>, {inr(r.total)}</p><p className="hint mt-0.5">{showDay(r.day)}, by {r.by}. {r.settle === "refund" ? "Money given back" : "Taken off what they owe"}</p></div>
              <Print className="icon-btn" label={`Print return ${r.number}`} url={`/api/files/return/${r.id}`} />
            </div>
          ))}
          <div className="grid gap-2.5">
            {ok && left && <Link className="btn btn-big" href={`/bills/${b.id}/return`}><Icon name="ret" />Return items</Link>}
            <Link className="btn btn-big" href={`/bills/new?copy=${b.id}`}><Icon name="plus" />Make a new bill like this</Link>
            {ok && !b.returns.length && b.day.slice(0, 7) === day.slice(0, 7) && <CancelBill bill={{ id: b.id, number: b.number, total: b.total, paid: atSale.reduce((a, p) => a + p.amount, 0), direct: b.direct.filter((p) => p.status === "ok").map((p) => ({ supplier: p.supplier, amount: p.amount })), name: b.customerId ? b.name : null, credit: b.credit }} askPin={needPin} />}
            {ok && b.day.slice(0, 7) !== day.slice(0, 7) && <p className="hint">This bill is from an earlier month, so its tax may already be reported. It cannot be cancelled now. Return the items instead.</p>}
          </div>
        </div>
      </div>
      <p className="hint">Saved {showTime(b.at)}</p>
    </>
  );
}
