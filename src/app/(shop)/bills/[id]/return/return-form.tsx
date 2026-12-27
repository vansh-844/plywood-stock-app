"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { returnShare, toRupee } from "@/lib/bill-math";
import { count, sizeText, type Method } from "@/lib/labels";
import { inr, parseQty } from "@/lib/money";
import type { Bill } from "@/server/queries";
import { Field, Head, Problem } from "@/ui/bits";
import { call, newId, useCall } from "@/ui/call";
import { Methods, Num } from "@/ui/fields";
import { Print } from "@/ui/files";
import { PinBox } from "@/ui/people";

export function ReturnForm({ bill, given, canRefund }: { bill: Bill; given: number; canRefund: boolean }) {
  const router = useRouter();
  const [requestId] = useState(newId);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [restock, setRestock] = useState(true), [settle, setSettle] = useState<"balance" | "refund">(bill.customerId ? "balance" : "refund"), [method, setMethod] = useState<Method>("cash");
  const [reason, setReason] = useState(""), [pin, setPin] = useState("");
  const [done, setDone] = useState<{ id: string; number: string; total: number } | null>(null);
  const { busy, error, setError, run } = useCall();

  const lines = bill.lines.filter((l) => l.qty - l.back > 1e-9).map((l) => {
    const text = qty[l.id] ?? "", n = text.trim() ? parseQty(text) : 0, max = Math.round((l.qty - l.back) * 1000) / 1000;
    const bad = n === null || n > max || (l.unit === "sqft" && !Number.isInteger(n)) ? `At most ${count(max, l.word)}` : "";
    const value = bad || !n ? 0 : [l.taxable, l.cgst, l.sgst, l.igst].reduce((a, x) => a + returnShare(x, l.qty, l.back, n), 0);
    return { l, text, n: n ?? 0, max, bad, value };
  });
  const back = lines.filter((x) => x.n > 0), all = lines.every((x) => x.n === x.max);
  const total = all ? bill.total - given : Math.min(toRupee(lines.reduce((a, x) => a + x.value, 0)), bill.total - given);
  const cut = back.some((x) => x.l.cut);

  if (done)
    return (
      <div className="mx-auto w-full max-w-md space-y-4 pt-6" role="status">
        <h1>Return {done.number} is saved</h1>
        <p className="card text-3xl font-semibold">{inr(done.total)}<span className="mt-1 block text-[17px] font-normal text-muted">{settle === "refund" ? "Give this back to the customer" : `Taken off what ${bill.name} owes`}</span></p>
        <div className="flex gap-3 *:flex-1"><Print url={`/api/files/return/${done.id}`} /><Link className="btn" href={`/bills/${bill.id}`}>Open the bill</Link></div>
      </div>
    );
  return (
    <form className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4"
      onSubmit={(e) => (e.preventDefault(), run(async () => {
        setDone(await call("returnItems", { requestId, billId: bill.id, items: back.map((x) => ({ billItemId: x.l.id, qty: x.n })), restock, settle, method, reason, ownerPin: pin || null }));
        router.refresh();
      }))}>
      <Head title="Return items" sub={`Bill ${bill.number}, ${bill.name || "Walk-in"}`} back={`/bills/${bill.id}`}>
        <button type="button" className="btn btn-small" onClick={() => setQty(Object.fromEntries(lines.map((x) => [x.l.id, String(x.max)])))}>Everything came back</button>
      </Head>
      <div className="list">
        {lines.map(({ l, text, max, bad }) => (
          <div key={l.id} className="row flex-wrap">
            <span className="min-w-44 flex-1"><span className="block font-medium">{l.name}</span><span className="hint block">{[sizeText(l, l.dimUnit), `${count(max, l.word)} can come back`].filter(Boolean).join(", ")}</span>{bad && <span className="block text-[15px] font-medium text-orange">{bad}</span>}</span>
            <span className="flex items-center gap-2">
              <button type="button" className="btn w-12 px-0 text-2xl" aria-label={`One less ${l.name}`} onClick={() => setQty({ ...qty, [l.id]: String(Math.max(0, (parseQty(text) ?? 0) - 1) || "") })}>−</button>
              <Num aria-label={`How many ${l.name} came back`} className="w-20! text-center font-semibold" placeholder="0" value={text} bad={!!bad} onChange={(e) => (setQty({ ...qty, [l.id]: e.target.value }), setError(null))} />
              <button type="button" className="btn w-12 px-0 text-2xl" aria-label={`One more ${l.name}`} onClick={() => setQty({ ...qty, [l.id]: String(Math.min(max, (parseQty(text) ?? 0) + 1)) })}>+</button>
            </span>
          </div>
        ))}
      </div>
      <fieldset className="card space-y-2"><legend className="sr-only">Condition</legend>
        <p className="label">Can it be sold again?</p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="chip rounded-xl" aria-pressed={restock} onClick={() => setRestock(true)}>Yes, back in stock</button>
          <button type="button" className="chip rounded-xl" aria-pressed={!restock} onClick={() => setRestock(false)}>No, damaged</button>
        </div>
        {cut && restock && <p className="hint">Cut pieces do not go back in stock, since they are no longer full sheets.</p>}
      </fieldset>
      <fieldset className="card space-y-3"><legend className="sr-only">Money</legend>
        <p className="label">What about the money?</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {bill.customerId && <button type="button" className="chip rounded-xl" aria-pressed={settle === "balance"} onClick={() => setSettle("balance")}>Take off what they owe</button>}
          <button type="button" className="chip rounded-xl" aria-pressed={settle === "refund"} onClick={() => setSettle("refund")}>Give money back</button>
        </div>
        {settle === "refund" && <><Methods label="Given back by" value={method} onPick={setMethod} />{!canRefund && <PinBox value={pin} onChange={setPin} />}</>}
      </fieldset>
      <Field label="Note"><input className="field" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="Why it came back, if useful" /></Field>
      <Problem error={error} />
      <div className="bar"><button className="btn btn-main" disabled={busy || !back.length || lines.some((x) => x.bad)}>{busy ? "Saving" : back.length ? `Save return, ${inr(total)}` : "Choose what came back"}</button></div>
    </form>
  );
}
