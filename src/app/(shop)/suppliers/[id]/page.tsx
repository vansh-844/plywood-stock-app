import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { showDay } from "@/lib/dates";
import { count, METHOD_NAME, phoneText } from "@/lib/labels";
import { inr, rupees } from "@/lib/money";
import { read } from "@/server/auth";
import { isOwner, mayPayOut } from "@/server/context";
import { supplierPage, type SupplierEntry } from "@/server/queries";
import { Empty, H2, Head, Words } from "@/ui/bits";
import { Icon, Pic } from "@/ui/icons";
import { LazyRows } from "@/ui/lazy";
import { ChangeBalance } from "../../payments/change-balance";
import { CancelAdjustment, CancelPayment } from "../../payments/cancel-payment";
import { EditSupplier } from "./edit-supplier";

export const metadata: Metadata = { title: "Supplier" };

const LINK = "underline decoration-edge underline-offset-4 hover:decoration-ink";
const what = (r: SupplierEntry) => ({
  opening: "From before this app", purchase: `Purchase ${r.purchase}`, purchase_change: `Rates of purchase ${r.purchase} changed`, purchase_cancel: `Purchase ${r.purchase} cancelled`, purchase_return: `Purchase return ${r.ret}`,
  payment_out: `Paid by ${METHOD_NAME[r.method!]}`, payment_in: `Money back by ${METHOD_NAME[r.method!]}`, payment_cancel: `Payment ${r.payment ?? ""} cancelled`,
  direct: `Paid directly by ${r.customer}`, change: "Balance changed", adjustment_cancel: r.customer ? `Direct payment by ${r.customer} cancelled` : "Balance change cancelled",
}[r.kind] ?? r.kind);

export default async function Page({ params }: PageProps<"/suppliers/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { s, payOut, owner, day } = await read(async (ctx) => ({ day: ctx.today, s: await supplierPage(ctx, id), payOut: mayPayOut(ctx), owner: isOwner(ctx) }));
  if (!s) notFound();
  const v = s.supplier;
  return (
    <>
      <Head title={v.name} sub={["Supplier", phoneText(v.phone), v.address, v.gstin && `GST ${v.gstin}`].filter(Boolean).join(", ")} back="/customers?show=suppliers">
        <EditSupplier start={v} owner={owner} />
      </Head>
      <div className="grid items-start gap-x-9 gap-y-4 lg:grid-cols-[350px_minmax(0,1fr)]">
        <div className="space-y-4">
          <div className="panel">
            {v.balance !== null && <><p className="text-[15px] font-medium text-muted">{v.balance < 0 ? "They owe the shop" : "The shop owes them"}</p><p className="huge mb-4" data-testid="balance">{inr(Math.abs(v.balance))}</p></>}
            <div className="grid gap-2.5">
              <Link className="btn btn-main" href="/purchases/new">New purchase</Link>
              {payOut && <Link className="btn btn-big btn-white" href={`/payments?out=1&supplier=${id}`}>Pay them</Link>}
              {payOut && <Link className="btn btn-big btn-white" href={`/payments?direct=1&supplier=${id}`}>A party paid them</Link>}
              {owner && v.balance !== null && <ChangeBalance kind="supplier" id={id} name={v.name} balance={v.balance} today={day} />}
            </div>
          </div>
          <section aria-label="Purchases"><H2>Purchases</H2>
            {s.goods.length ? <div className="list">{s.goods.map((g) => <Link key={g.id} href={`/purchases/${g.id}`} className={`row ${g.status === "ok" ? "" : "text-muted"}`}><Words name={g.number ?? (g.billNo ? `Their bill ${g.billNo}` : "No number")} sub={[showDay(g.day), g.number && g.billNo && `their bill ${g.billNo}`, count(g.items, "item")].filter(Boolean).join(", ")} />{g.status !== "ok" ? <span className="tag">Cancelled</span> : g.total ? <span className="num amount">{inr(g.total)}</span> : g.missing ? <span className="tag tag-warn">Rate missing</span> : <Icon name="next" size={18} weight={2.2} className="text-muted" />}</Link>)}</div> : <Empty icon="truck">No purchases yet</Empty>}
          </section>
        </div>
        {owner && (
          <section aria-label="History"><H2>History</H2>
            {s.entries.length ? <LazyRows name="history">{s.entries.map((r) => {
              const at = r.returnId ? `/purchase-returns/${r.returnId}` : r.purchaseId ? `/purchases/${r.purchaseId}` : null;
              return (
                <div key={r.seq} className="row items-start">
                  <Pic name={r.adjustmentId ? (r.customer ? "customers" : "edit") : r.paymentId ? "payments" : r.returnId ? "ret" : "truck"} good={r.kind === "payment_out"} />
                  <Words name={at ? <Link className={LINK} href={at}>{what(r)}</Link> : what(r)} sub={`${showDay(r.day)}, by ${r.by}${r.note ? `. ${r.note}` : ""}`} tags={r.adjustmentStatus === "cancelled" && r.kind !== "adjustment_cancel" ? <span className="tag">Cancelled</span> : r.adjustmentStatus === "ok" && <CancelAdjustment id={r.adjustmentId!} title={`Cancel ${inr(Math.abs(r.amount))} from ${showDay(r.day)}?`} />} />
                  <span className="text-right"><span className={`num amount block ${r.amount < 0 ? "text-good-ink" : ""}`}>{r.amount < 0 ? "−" : "+"}{rupees(Math.abs(r.amount))}</span><span className="hint tabular-nums">{r.after < 0 ? `They owe ${rupees(-r.after)}` : `Shop owes ${rupees(r.after)}`}</span></span>
                </div>
              );
            })}</LazyRows> : <Empty icon="clock">Nothing yet</Empty>}
          </section>
        )}
        {payOut && s.payments.length > 0 && <section aria-label="Payments"><H2>Payments</H2>
          <div className="list">{s.payments.map((p) => (
            <div key={p.id} className={`row ${p.status === "ok" ? "" : "text-muted"}`}><Pic name="payments" /><Words name={`${p.direction === "in" ? "From them, " : ""}${showDay(p.day)}, ${METHOD_NAME[p.method]}`} sub={[p.number, p.note, `by ${p.by}`].filter(Boolean).join(", ")} tags={p.status !== "ok" && <span className="tag whitespace-normal">Cancelled. {p.cancelReason}</span>} />
              <span className="flex flex-col items-end"><span className={`num amount ${p.status === "ok" ? "" : "line-through"}`}>{inr(p.amount)}</span>{owner && p.status === "ok" && <CancelPayment id={p.id} title={`Cancel ${inr(p.amount)} ${p.direction === "in" ? "from" : "to"} ${p.name}?`} />}</span></div>
          ))}</div>
        </section>}
      </div>
    </>
  );
}
