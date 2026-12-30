import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { overLimit } from "@/lib/block";
import { addDays, daysBetween, showDay } from "@/lib/dates";
import { dueText } from "@/lib/dues";
import { count, phoneText } from "@/lib/labels";
import { inr, rupees } from "@/lib/money";
import { read } from "@/server/auth";
import { isOwner, mayPayOut } from "@/server/context";
import { account, shop, type AccountRow } from "@/server/queries";
import { Empty, H2, Head, Note, Words } from "@/ui/bits";
import { Icon, Pic, type IconName } from "@/ui/icons";
import { LazyRows } from "@/ui/lazy";
import { ChangeBalance } from "../../payments/change-balance";
import { CancelAdjustment, CancelPayment } from "../../payments/cancel-payment";
import { Statement } from "./statement";

export const metadata: Metadata = { title: "Party" };

const LINK = "underline decoration-edge underline-offset-4 hover:decoration-ink";
const PICS: Record<string, IconName> = { bill: "bill", bill_cancel: "bill", payment_in: "payments", payment_out: "payments", direct: "truck", change: "edit", adjustment_cancel: "edit", payment_cancel: "payments", credit_note: "ret" };
const by = (r: AccountRow) => (r.method === "upi" ? "UPI" : r.method);
const what = (r: AccountRow) => ({
  opening: "Dues from before this app", bill: `Bill ${r.billNumber}`, bill_cancel: `Bill ${r.billNumber} cancelled`,
  payment_in: `Paid by ${by(r)}`, payment_out: `Money given to them by ${by(r)}`,
  payment_cancel: `Payment ${r.paymentNumber ?? ""} cancelled`, credit_note: `Sale return ${r.returnNumber}`,
  direct: `Paid directly to ${r.supplier}`, change: "Balance changed", adjustment_cancel: r.supplier ? `Direct payment to ${r.supplier} cancelled` : "Balance change cancelled",
}[r.kind] ?? r.kind);

export default async function Page({ params }: PageProps<"/customers/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { a, s, owner, payOut, day, me } = await read(async (ctx) => ({ a: await account(ctx, id), s: await shop(ctx), owner: isOwner(ctx), payOut: mayPayOut(ctx), day: ctx.today, me: ctx.user.name }));
  if (!a) notFound();
  const over = overLimit(a.customer, 0);
  const c = a.customer, rows = [...a.rows].reverse();
  const numbers = new Map(a.rows.map((r) => [r.billId, r.billNumber]));
  const canCancel = (r: AccountRow) => !!r.paymentId && (r.kind === "payment_in" || r.kind === "payment_out") && r.paymentStatus === "ok" && !r.returnId && (owner || (r.kind === "payment_in" && r.by === me && r.day === day));
  return (
    <>
      <Head title={c.name} sub={[phoneText(c.phone), c.address, c.gstin && `GST ${c.gstin}`].filter(Boolean).join(", ")} back="/customers">
        <Link className="btn" href={`/customers/${id}/edit`}><Icon name="edit" size={19} />Change details</Link>
      </Head>
      <div className="grid items-start gap-x-9 gap-y-4 lg:grid-cols-[350px_minmax(0,1fr)]">
        <div className="space-y-4">
          <div className="panel">
            <p className="text-[15px] font-medium text-muted">{c.balance < 0 ? "The shop owes them" : "Owes"}</p>
            <p className="huge" data-testid="balance">{inr(Math.abs(c.balance))}</p>
            <p className={`mt-1 text-[15.5px] ${c.balance > c.creditLimit ? "font-semibold text-orange" : "font-medium text-muted"}`}>Credit limit {inr(c.creditLimit)}, {count(c.paymentDays, "day")} to pay</p>
            {a.due.amount > 0 ? <p className="mt-2.5" data-testid="due"><span className={`tag ${a.due.late ? "tag-warn" : ""}`}>{inr(a.due.amount)} {a.due.late ? `due, ${dueText(a.due)}` : "due today"}</span></p> : a.due.next && c.balance > 0 && <p className="hint mt-1">Next due on {showDay(a.due.next, day)}</p>}
            {over && <Note className="mt-3.5"><p className="text-[17px] font-bold">Over the credit limit</p><p className="mt-1">{owner ? "New bills need your OK." : "New bills need the owner's OK."}</p></Note>}
            <div className="mt-4 grid gap-2.5">
              <Link className="btn btn-main" href={`/payments?customer=${id}`}>Take payment</Link>
              <Link className="btn btn-big btn-white" href={`/bills/new?customer=${id}`}>New bill</Link>
              {payOut && c.balance < 0 && <Link className="btn btn-big btn-white" href={`/payments?out=1&customer=${id}`}>Give money back</Link>}
              {payOut && <Link className="btn btn-big btn-white" href={`/payments?direct=1&customer=${id}`}>They paid a supplier</Link>}
              {owner && <ChangeBalance kind="customer" id={id} name={c.name} balance={c.balance} today={day} />}
            </div>
          </div>
          {a.aged.dues.length > 0 && c.balance > 0 && (
            <section aria-label="Not paid yet">
              <H2>Not paid yet</H2>
              <div className="list">
                {a.aged.dues.map((d, i) => {
                  const days = daysBetween(d.date, day), by = addDays(d.date, c.paymentDays);
                  return (
                    <div key={i} className="row">
                      <Words name={d.billId ? <Link className={LINK} href={`/bills/${d.billId}`}>Bill {numbers.get(d.billId)}</Link> : "Earlier dues"} sub={`${showDay(d.date, day)}, ${days === 0 ? "today" : `${days} day${days === 1 ? "" : "s"} old`}. ${by > day ? `Due ${showDay(by, day)}` : by === day ? "Due today" : `${count(daysBetween(by, day), "day")} late`}`} />
                      <span className="text-right"><span className="num amount block">{inr(d.left)}</span>{d.billId && <Link className="link min-h-7 text-[14.5px]" href={`/payments?customer=${id}&bill=${d.billId}`}>Pay this one</Link>}</span>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
          <Statement id={id} name={c.name} phone={c.phone} shop={s.name} balance={c.balance} first={a.rows[0]?.day ?? day} today={day} />
        </div>
        <section aria-label="History">
          <H2>History</H2>
          {rows.length ? (
            <LazyRows name="history">
              {rows.map((r) => (
                <div key={r.seq} className="row items-start">
                  <Pic name={PICS[r.kind] ?? "customers"} good={r.kind === "payment_in"} />
                  <div className="min-w-0 flex-1">
                    <span className="name">{r.billId && (r.kind === "bill" || r.kind === "bill_cancel" || r.kind === "credit_note") ? <Link className={LINK} href={r.returnId ? `/returns/${r.returnId}` : `/bills/${r.billId}`}>{what(r)}</Link> : what(r)}
                      {(r.paymentStatus === "cancelled" || r.adjustmentStatus === "cancelled") && !r.kind.endsWith("_cancel") && <> <span className="tag">Cancelled</span></>}</span>
                    <p className="hint mt-0.5">{showDay(r.day, day)}, by {r.by}{r.note && `. ${r.note}`}</p>
                    {(r.kind === "payment_in" || r.kind === "payment_out") && r.paymentNumber && r.paymentStatus === "ok" && (
                      <div className="-mb-2 flex gap-4">
                        <a className="link text-[14.5px]" href={`/api/files/receipt/${r.paymentId}`} target="_blank">Receipt</a>
                        {canCancel(r) && <CancelPayment id={r.paymentId!} title={`Cancel ${inr(Math.abs(r.amount))} from ${showDay(r.day, day)}?`} />}
                      </div>
                    )}
                    {owner && r.adjustmentStatus === "ok" && <div className="-mb-2"><CancelAdjustment id={r.adjustmentId!} title={`Cancel ${inr(Math.abs(r.amount))} from ${showDay(r.day, day)}?`} /></div>}
                  </div>
                  <div className="text-right">
                    <span className={`num amount block ${r.amount < 0 ? "text-good-ink" : ""}`}>{r.amount < 0 ? "−" : "+"}{rupees(Math.abs(r.amount))}</span>
                    <span className="hint tabular-nums">{r.after < 0 ? `Shop owes ${rupees(-r.after)}` : `Owes ${rupees(r.after)}`}</span>
                  </div>
                </div>
              ))}
            </LazyRows>
          ) : <Empty icon="clock">Nothing yet</Empty>}
        </section>
      </div>
    </>
  );
}
