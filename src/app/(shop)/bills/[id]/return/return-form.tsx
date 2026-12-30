"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { goodsOf, returnShare, toRupee } from "@/lib/bill-math";
import { count, sizeText, type Method } from "@/lib/labels";
import { inr, parseQty } from "@/lib/money";
import type { Bill } from "@/server/queries";
import { Field, Finish, Head, Problem, Words } from "@/ui/bits";
import { call, newId, useCall } from "@/ui/call";
import { Methods, Stepper } from "@/ui/fields";
import { Print } from "@/ui/files";
import { goodsIcon, Pic } from "@/ui/icons";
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
  const charges = bill.freight + bill.otherCharge, goods = goodsOf({ ...bill, charges });
  const total = all ? goods - given : Math.min(toRupee(lines.reduce((a, x) => a + x.value, 0)), goods - given);
  const cut = back.some((x) => x.l.cut);

  if (done)
    return (
      <Finish title={`Sale return ${done.number} is saved`} amount={inr(done.total)} sub={settle === "refund" ? "Give this money back" : `Taken off what ${bill.name} owes`}>
        <div className="grid grid-cols-2 gap-2.5"><Print className="btn btn-big" url={`/api/files/return/${done.id}`} /><Link className="btn btn-big" href={`/bills/${bill.id}`}>Open the bill</Link></div>
        <Link className="link self-center" href="/returns">All sale returns</Link>
      </Finish>
    );
  return (
    <form className="page max-w-[720px]"
      onSubmit={(e) => (e.preventDefault(), run(async () => {
        setDone(await call("returnItems", { requestId, billId: bill.id, items: back.map((x) => ({ billItemId: x.l.id, qty: x.n })), restock, settle, method, reason, ownerPin: pin || null }));
        router.refresh();
      }))}>
      <Head title="Return items" sub={`Bill ${bill.number}, ${bill.name || "Walk-in"}`} back={`/bills/${bill.id}`} />
      <button type="button" className="btn self-start" onClick={() => setQty(Object.fromEntries(lines.map((x) => [x.l.id, String(x.max)])))}>Everything came back</button>
      <div className="list">
        {lines.map(({ l, text, max, bad }) => (
          <div key={l.id} className="row flex-wrap">
            <Pic name={goodsIcon(l.word)} />
            <Words className="min-w-44" name={l.name} sub={[sizeText(l, l.dimUnit), `${count(max, l.word)} can come back`].filter(Boolean).join(", ")} bad={bad} />
            <span className="max-md:ml-auto">
              <Stepper small item={l.name} label={`How many ${l.name} came back`} placeholder="0" value={text} bad={!!bad} onChange={(e) => (setQty({ ...qty, [l.id]: e.target.value }), setError(null))}
                onStep={(by) => setQty({ ...qty, [l.id]: by < 0 ? String(Math.max(0, (parseQty(text) ?? 0) - 1) || "") : String(Math.min(max, (parseQty(text) ?? 0) + 1)) })} />
            </span>
          </div>
        ))}
      </div>
      <fieldset><legend className="mb-2 text-[17px] font-bold">Can it be sold again?</legend>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="opt" aria-pressed={restock} onClick={() => setRestock(true)}>Yes, back in stock</button>
          <button type="button" className="opt" aria-pressed={!restock} onClick={() => setRestock(false)}>No, damaged</button>
        </div>
        {cut && restock && <p className="hint mt-2">Cut pieces do not go back in stock, since they are no longer full sheets.</p>}
      </fieldset>
      {charges > 0 && <p className="hint text-[15px]">{inr(charges)} for freight and other charges on this bill is not given back.</p>}
      <fieldset><legend className="mb-2 text-[17px] font-bold">What about the money?</legend>
        <div className="grid grid-cols-2 gap-2">
          {bill.customerId && <button type="button" className="opt" aria-pressed={settle === "balance"} onClick={() => setSettle("balance")}>Take off what they owe</button>}
          <button type="button" className="opt" aria-pressed={settle === "refund"} onClick={() => setSettle("refund")}>Give money back</button>
        </div>
        {settle === "refund" && <div className="mt-2.5 space-y-3"><Methods label="Given back by" value={method} onPick={setMethod} />{!canRefund && <PinBox value={pin} onChange={setPin} />}</div>}
      </fieldset>
      <Field label="Note"><input className="field" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="Why it came back, if useful" /></Field>
      <Problem error={error} />
      <div className="bar"><button className="btn btn-main" disabled={busy || !back.length || lines.some((x) => x.bad)}>{busy ? "Saving" : back.length ? `Save return, ${inr(total)}` : "Choose what came back"}</button></div>
    </form>
  );
}
