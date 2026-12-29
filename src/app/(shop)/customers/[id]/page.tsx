import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { whyBlocked } from "@/lib/block";
import { daysBetween, showDay } from "@/lib/dates";
import { phoneText } from "@/lib/labels";
import { inr, rupees } from "@/lib/money";
import { read } from "@/server/auth";
import { isOwner, mayPayOut } from "@/server/context";
import { account, shop, type AccountRow } from "@/server/queries";
import { Empty, Head } from "@/ui/bits";
import { CancelPayment } from "../../payments/cancel-payment";
import { Statement } from "./statement";

export const metadata: Metadata = { title: "Customer" };

const by = (r: AccountRow) => (r.method === "upi" ? "UPI" : r.method);
const what = (r: AccountRow) => ({
  opening: "Dues from before this app", bill: `Bill ${r.billNumber}`, bill_cancel: `Bill ${r.billNumber} cancelled`,
  payment_in: `Paid by ${by(r)}`, payment_out: `Money given to them by ${by(r)}`,
  payment_cancel: `Payment ${r.paymentNumber ?? ""} cancelled`, credit_note: `Return ${r.returnNumber}`,
}[r.kind] ?? r.kind);

export default async function Page({ params }: PageProps<"/customers/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { a, s, owner, payOut, day, me } = await read(async (ctx) => ({ a: await account(ctx, id), s: await shop(ctx), owner: isOwner(ctx), payOut: mayPayOut(ctx), day: ctx.today, me: ctx.user.name }));
  if (!a) notFound();
  const blocked = whyBlocked({ ...a.customer, oldestDays: a.aged.oldestDays }, 0, s.maxDueDays);
  const c = a.customer, rows = [...a.rows].reverse();
  const numbers = new Map(a.rows.map((r) => [r.billId, r.billNumber]));
  const canCancel = (r: AccountRow) => !!r.paymentId && (r.kind === "payment_in" || r.kind === "payment_out") && r.paymentStatus === "ok" && !r.returnId && (owner || (r.kind === "payment_in" && r.by === me && r.day === day));
  return (
    <>
      <Head title={c.name} sub={[phoneText(c.phone), c.address, c.gstin && `GST ${c.gstin}`].filter(Boolean).join(", ")} back="/customers">
        <Link className="link" href={`/customers/${id}/edit`}>Change details</Link>
      </Head>
      <div className="grid items-start gap-4 md:grid-cols-[340px_minmax(0,1fr)]">
        <div className="space-y-4">
          <div className="card">
            <p className="hint">{c.balance < 0 ? "The shop owes them" : "Owes"}</p>
            <p className="text-3xl font-semibold tabular-nums" data-testid="balance">{inr(Math.abs(c.balance))}</p>
            <p className={c.balance > c.creditLimit ? "font-medium text-orange" : "hint"}>Credit limit {inr(c.creditLimit)}</p>
            {blocked.length > 0 && <div className="warn mt-3"><p className="font-semibold">No new bills</p>{blocked.map((t) => <p key={t}>{t}</p>)}</div>}
            <div className="mt-4 grid gap-3">
              <Link className="btn btn-main" href={`/payments?customer=${id}`}>Take payment</Link>
              {!blocked.length && <Link className="btn" href={`/?customer=${id}`}>New bill</Link>}
              {payOut && c.balance < 0 && <Link className="btn" href={`/payments?out=1&customer=${id}`}>Give money back</Link>}
            </div>
          </div>
          {a.aged.dues.length > 0 && c.balance > 0 && (
            <div className="list">
              <h2 className="px-4 py-3">Not paid yet</h2>
              {a.aged.dues.map((d, i) => {
                const days = daysBetween(d.date, day);
                return (
                  <div key={i} className="row">
                    <span className="flex-1">{d.billId ? <Link className="font-medium text-blue underline underline-offset-2" href={`/bills/${d.billId}`}>Bill {numbers.get(d.billId)}</Link> : <span className="font-medium">Earlier dues</span>}
                      <span className="hint block">{showDay(d.date, day)}, {days === 0 ? "today" : `${days} day${days === 1 ? "" : "s"} old`}</span></span>
                    <span className="text-right"><span className="num block font-semibold">{inr(d.left)}</span>{d.billId && <Link className="text-[15px] font-medium text-blue underline underline-offset-2" href={`/payments?customer=${id}&bill=${d.billId}`}>Pay this one</Link>}</span>
                  </div>
                );
              })}
            </div>
          )}
          <Statement id={id} name={c.name} phone={c.phone} shop={s.name} balance={c.balance} first={a.rows[0]?.day ?? day} today={day} />
        </div>
        <section aria-label="History">
          <h2 className="mb-2">History</h2>
          {rows.length ? (
            <div className="list">
              {rows.map((r) => (
                <div key={r.seq} className="row items-start">
                  <div className="min-w-0 flex-1">
                    {r.billId && (r.kind === "bill" || r.kind === "bill_cancel" || r.kind === "credit_note") ? <Link className="font-medium text-blue underline underline-offset-2" href={`/bills/${r.billId}`}>{what(r)}</Link> : <span className="font-medium">{what(r)}</span>}
                    {r.paymentStatus === "cancelled" && r.kind !== "payment_cancel" && <span className="tag ml-2">Cancelled</span>}
                    <p className="hint">{showDay(r.day, day)}, by {r.by}{r.note && `. ${r.note}`}</p>
                    {(r.kind === "payment_in" || r.kind === "payment_out") && r.paymentNumber && r.paymentStatus === "ok" && (
                      <div className="flex gap-4">
                        <a className="link text-[15px]" href={`/api/files/receipt/${r.paymentId}`} target="_blank">Receipt</a>
                        {canCancel(r) && <CancelPayment id={r.paymentId!} title={`Cancel ${inr(Math.abs(r.amount))} from ${showDay(r.day, day)}?`} />}
                      </div>
                    )}
                  </div>
                  <div className="text-right">
                    <span className={`num block font-semibold ${r.amount < 0 ? "text-good-ink" : ""}`}>{r.amount < 0 ? "−" : "+"}{rupees(Math.abs(r.amount))}</span>
                    <span className="hint tabular-nums">{r.after < 0 ? `Shop owes ${rupees(-r.after)}` : `Owes ${rupees(r.after)}`}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : <Empty>Nothing yet</Empty>}
        </section>
      </div>
    </>
  );
}
