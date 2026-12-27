import type { Metadata } from "next";
import Link from "next/link";
import { isDay, showDay } from "@/lib/dates";
import { METHOD_NAME, METHODS } from "@/lib/labels";
import { inr } from "@/lib/money";
import { read } from "@/server/auth";
import { isOwner, mayPayOut } from "@/server/context";
import * as q from "@/server/queries";
import { Empty, Head } from "@/ui/bits";
import { CancelPayment } from "./cancel-payment";
import { PaymentsForm } from "./payments-loader";

export const metadata: Metadata = { title: "Payments" };

/** Also opened as /payments?customer=, &bill= or ?out=1&supplier= from other pages. */
export default async function Page({ searchParams }: PageProps<"/payments">) {
  const p = await searchParams;
  const data = await read(async (ctx) => {
    const payOut = mayPayOut(ctx), out = p.out === "1" && payOut, day = isDay(String(p.day ?? "")) ? String(p.day) : ctx.today;
    const billId = String(p.bill ?? ""), b = /^[0-9a-f-]{36}$/.test(billId) ? await q.bill(ctx, billId) : null;
    return {
      out, payOut, day, today: ctx.today, owner: isOwner(ctx), me: ctx.user.id, storeKey: `payments:${ctx.businessId}:${ctx.user.id}:${out ? "out" : "in"}`, shop: await q.shop(ctx),
      customers: await q.customers(ctx), suppliers: out ? await q.suppliers(ctx) : [], rows: await q.payments(ctx, out ? "out" : "in", day), bill: b && { id: b.id, number: b.number },
    };
  });
  const { out, rows, today, day, owner } = data, ok = rows.filter((r) => r.status === "ok");
  return (
    <>
      <Head title="Payments" />
      {data.payOut && (
        <nav aria-label="Which way" className="grid grid-cols-2 gap-2 md:max-w-md">
          <Link href="/payments" className="chip rounded-xl" aria-current={out ? undefined : "page"}>Money received</Link>
          <Link href="/payments?out=1" className={`chip rounded-xl ${out ? "border-orange! bg-orange!" : ""}`} aria-current={out ? "page" : undefined}>Money paid out</Link>
        </nav>
      )}
      <PaymentsForm key={data.storeKey} storeKey={data.storeKey} direction={out ? "out" : "in"} today={today} owner={owner} shopState={data.shop.stateCode} defaultLimit={data.shop.defaultCreditLimit}
        people={[...data.suppliers.map((s) => ({ ...s, kind: "supplier" as const })), ...data.customers.map((c) => ({ kind: "customer" as const, id: c.id, name: c.name, phone: c.phone, balance: c.balance }))]}
        saved={ok.map((r) => ({ who: r.customerId ?? r.supplierId ?? "", amount: r.amount, day: r.day }))}
        start={{ person: String(p.customer ?? p.supplier ?? "") || null, bill: data.bill }} />
      <section className="space-y-3" aria-label="Saved payments">
        <div className="flex flex-wrap items-end gap-3">
          <h2 className="flex-1 pb-2">{out ? "Paid out" : "Received"}, {day === today ? "today" : showDay(day, today)}</h2>
          <form className="flex items-end gap-2">{out && <input type="hidden" name="out" value="1" />}
            <label><span className="sr-only">Another day</span><input type="date" name="day" className="field" defaultValue={day} max={today} /></label><button className="btn">Show</button></form>
        </div>
        {rows.length > 0 && <p className="hint">{inr(ok.reduce((a, r) => a + r.amount, 0))} in all. {METHODS.map((m) => [m, ok.filter((r) => r.method === m).reduce((a, r) => a + r.amount, 0)] as const).filter(([, n]) => n).map(([m, n]) => `${METHOD_NAME[m]} ${inr(n)}`).join(", ")}</p>}
        {rows.length ? (
          <div className="list">
            {rows.map((r) => (
              <div key={r.id} className={`row flex-wrap ${r.status === "ok" ? "" : "text-muted"}`}>
                <span className="min-w-44 flex-1">
                  <Link className="font-medium underline-offset-2 hover:underline" href={r.customerId ? `/customers/${r.customerId}` : r.supplierId ? `/suppliers/${r.supplierId}` : "/payments"}>{r.name}</Link>
                  <span className="hint block">{[r.number, METHOD_NAME[r.method], r.day !== day && `paid on ${showDay(r.day, today)}`, r.billNumber && `for bill ${r.billNumber}`, r.note, `by ${r.by}`].filter(Boolean).join(", ")}</span>
                  {r.status !== "ok" && <span className="tag">Cancelled. {r.cancelReason}</span>}
                </span>
                <span className={`num font-semibold ${r.status === "ok" ? "" : "line-through"}`}>{inr(r.amount)}</span>
                {r.status === "ok" && r.number && (
                  <span className="flex gap-4"><a className="link" href={`/api/files/receipt/${r.id}`} target="_blank">Receipt</a>
                    {(owner || (!out && r.createdBy === data.me && r.day === today)) && <CancelPayment id={r.id} title={`Cancel ${inr(r.amount)} ${out ? "to" : "from"} ${r.name}?`} />}</span>
                )}
              </div>
            ))}
          </div>
        ) : <Empty>{out ? "Nothing paid out" : "No payments"} on this day.{!out && " Money taken with a bill is on the bill."}</Empty>}
      </section>
    </>
  );
}
