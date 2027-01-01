import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { isDay, showDay } from "@/lib/dates";
import { METHOD_NAME, METHODS } from "@/lib/labels";
import { inr } from "@/lib/money";
import { read, signedIn } from "@/server/auth";
import { isOwner, mayPayOut } from "@/server/context";
import * as q from "@/server/queries";
import { Empty, Head, Words } from "@/ui/bits";
import { Avatar, Pic } from "@/ui/icons";
import { Bones } from "@/ui/skeleton";
import { CancelAdjustment, CancelPayment } from "./cancel-payment";
import { DirectForm } from "./direct-form";
import { PaymentBones } from "./payment-bones";
import { PaymentsForm } from "./payments-loader";

export const metadata: Metadata = { title: "Payments" };

/** Also opened as /payments?customer=, &bill=, ?out=1&supplier= or ?direct=1&customer=&supplier= from other pages. */
export default async function Page({ searchParams }: PageProps<"/payments">) {
  const p = await searchParams, payOut = mayPayOut(await signedIn()), direct = p.direct === "1" && payOut, out = !direct && p.out === "1" && payOut;
  return (
    <>
      <Head title="Payments" />
      {payOut && (
        <nav aria-label="Which way" className="seg md:w-[600px]">
          <Link href="/payments" className={out || direct ? "" : "bg-ink! text-white"} aria-current={out || direct ? undefined : "page"}>Money received</Link>
          <Link href="/payments?out=1" className={out ? "bg-orange! text-white" : ""} aria-current={out ? "page" : undefined}>Money paid out</Link>
          <Link href="/payments?direct=1" className={direct ? "bg-ink! text-white" : ""} aria-current={direct ? "page" : undefined}>Party paid supplier</Link>
        </nav>
      )}
      <Suspense key={`${direct} ${out}`} fallback={<Bones now><PaymentBones /></Bones>}><Payments p={p} direct={direct} out={out} /></Suspense>
    </>
  );
}

async function Payments({ p, direct, out }: { p: Awaited<PageProps<"/payments">["searchParams"]>; direct: boolean; out: boolean }) {
  const data = await read(async (ctx) => {
    const day = isDay(String(p.day ?? "")) ? String(p.day) : ctx.today;
    const billId = String(p.bill ?? ""), b = /^[0-9a-f-]{36}$/.test(billId) ? await q.bill(ctx, billId) : null;
    return {
      directRows: direct ? await q.directPayments(ctx, day) : [], day, today: ctx.today, owner: isOwner(ctx), me: ctx.user.id, storeKey: `payments:${ctx.businessId}:${ctx.user.id}:${out ? "out" : "in"}`, shop: await q.shop(ctx),
      customers: await q.customers(ctx), suppliers: out || direct ? await q.suppliers(ctx) : [], rows: await q.payments(ctx, out ? "out" : "in", day), bill: b && { id: b.id, number: b.number },
    };
  });
  const { rows, today, day, owner } = data, ok = rows.filter((r) => r.status === "ok");
  const people = [...data.suppliers.map((s) => ({ kind: "supplier" as const, id: s.id, name: s.name, phone: s.phone, ...(s.balance !== null && { balance: -s.balance }) })), ...data.customers.map((c) => ({ kind: "customer" as const, id: c.id, name: c.name, phone: c.phone, balance: c.balance }))];
  return (
    <>
      {direct ? <>
        <DirectForm key={`${p.customer}${p.supplier}`} today={today} customers={people.filter((x) => x.kind === "customer")} suppliers={people.filter((x) => x.kind === "supplier")} start={{ customer: String(p.customer ?? "") || null, supplier: String(p.supplier ?? "") || null }} />
        <DirectList rows={data.directRows} day={day} today={today} owner={owner} />
      </> : <>
      <PaymentsForm key={data.storeKey} storeKey={data.storeKey} direction={out ? "out" : "in"} today={today} owner={owner} shop={data.shop}
        people={people}
        saved={ok.map((r) => ({ who: r.customerId ?? r.supplierId ?? "", amount: r.amount, day: r.day }))}
        start={{ person: String(p.customer ?? p.supplier ?? "") || null, bill: data.bill }} />
      <section aria-label="Saved payments" className="mt-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h2>{out ? "Paid out" : "Received"}, {day === today ? "today" : showDay(day, today)}</h2>
          <form className="flex items-center gap-2">{out && <input type="hidden" name="out" value="1" />}
            <label><span className="sr-only">Another day</span><input type="date" name="day" className="field field-small font-medium" defaultValue={day} max={today} /></label><button className="btn">Show</button></form>
        </div>
        {rows.length > 0 && <p className="hint mt-1.5 text-[15px]">{inr(ok.reduce((a, r) => a + r.amount, 0))} in all. {METHODS.map((m) => [m, ok.filter((r) => r.method === m).reduce((a, r) => a + r.amount, 0)] as const).filter(([, n]) => n).map(([m, n]) => `${METHOD_NAME[m]} ${inr(n)}`).join(", ")}</p>}
        {rows.length ? (
          <div className="list">
            {rows.map((r) => (
              <div key={r.id} className={`row flex-wrap items-start md:items-center ${r.status === "ok" ? "" : "text-muted"}`}>
                {r.supplierId ? <Pic name="truck" /> : <Avatar name={r.name} />}
                <Words name={<Link className="hover:underline" prefetch={false} href={r.customerId ? `/customers/${r.customerId}` : r.supplierId ? `/suppliers/${r.supplierId}` : "/payments"}>{r.name}</Link>}
                  sub={[r.number, METHOD_NAME[r.method], r.day !== day && `paid on ${showDay(r.day, today)}`, r.billNumber && `for bill ${r.billNumber}`, r.purchaseReturn && !r.note.includes(r.purchaseReturn) && `for ${r.purchaseReturn}`, r.note, `by ${r.by}`].filter(Boolean).join(", ")}
                  tags={r.status !== "ok" && <span className="tag whitespace-normal">Cancelled. {r.cancelReason}</span>} />
                <span className={`num amount ${r.status === "ok" ? "" : "line-through"}`}>{inr(r.amount)}</span>
                {r.status === "ok" && r.number && (
                  <span className="flex gap-4 max-md:-my-2.5 max-md:basis-full max-md:pl-[55px]"><a className="link text-[15px]" href={`/api/files/receipt/${r.id}`} target="_blank">Receipt</a>
                    {(owner || (!out && r.createdBy === data.me && r.day === today)) && <CancelPayment id={r.id} title={`Cancel ${inr(r.amount)} ${out ? "to" : "from"} ${r.name}?`} />}</span>
                )}
              </div>
            ))}
          </div>
        ) : <Empty icon="payments">{out ? "Nothing paid out" : "No payments"} on this day.{!out && " Money taken with a bill is on the bill."}</Empty>}
      </section>
      </>}
    </>
  );
}

function DirectList({ rows, day, today, owner }: { rows: q.DirectRow[]; day: string; today: string; owner: boolean }) {
  const ok = rows.filter((r) => r.status === "ok");
  return (
    <section aria-label="Saved direct payments" className="mt-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h2>Paid directly, {day === today ? "today" : showDay(day, today)}</h2>
        <form className="flex items-center gap-2"><input type="hidden" name="direct" value="1" />
          <label><span className="sr-only">Another day</span><input type="date" name="day" className="field field-small font-medium" defaultValue={day} max={today} /></label><button className="btn">Show</button></form>
      </div>
      {ok.length > 0 && <p className="hint mt-1.5 text-[15px]">{inr(ok.reduce((a, r) => a + r.amount, 0))} in all. None of it is in the drawer or the bank</p>}
      {rows.length ? (
        <div className="list">
          {rows.map((r) => (
            <div key={r.id} className={`row items-start md:items-center ${r.status === "ok" ? "" : "text-muted"}`}>
              <Avatar name={r.customer} />
              <Words name={<>{r.customerId ? <Link className="hover:underline" prefetch={false} href={`/customers/${r.customerId}`}>{r.customer}</Link> : r.customer} paid <Link className="hover:underline" prefetch={false} href={`/suppliers/${r.supplierId}`}>{r.supplier}</Link></>}
                sub={[r.day !== day && `paid on ${showDay(r.day, today)}`, r.bill && `bill ${r.bill}`, r.note, `by ${r.by}`].filter(Boolean).join(", ")} tags={r.status !== "ok" && <span className="tag whitespace-normal">Cancelled. {r.cancelReason}</span>} />
              <span className="flex flex-col items-end"><span className={`num amount ${r.status === "ok" ? "" : "line-through"}`}>{inr(r.amount)}</span>
                {owner && r.status === "ok" && r.customerId && <CancelAdjustment id={r.id} title={`Cancel ${inr(r.amount)} paid by ${r.customer} to ${r.supplier}?`} />}</span>
            </div>
          ))}
        </div>
      ) : <Empty icon="payments">No direct payments on this day</Empty>}
    </section>
  );
}
