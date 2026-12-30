"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { inr, parseRupees } from "@/lib/money";
import { Field, Note, Problem } from "@/ui/bits";
import { call, newId, useCall } from "@/ui/call";
import { Rupees } from "@/ui/fields";
import { owesText, PersonPicker, type Person } from "@/ui/people";

/** A party paid our supplier for us: one entry, both balances go down. No money came to the shop. */
export function DirectForm({ today, customers, suppliers, start }: { today: string; customers: Person[]; suppliers: Person[]; start: { customer: string | null; supplier: string | null } }) {
  const router = useRouter();
  const pick = (list: Person[], id: string | null) => { const p = list.find((x) => x.id === id); return { id: p?.id ?? null, text: p?.name ?? "" }; };
  const [requestId, setRequestId] = useState(newId);
  const [from, setFrom] = useState(() => pick(customers, start.customer)), [to, setTo] = useState(() => pick(suppliers, start.supplier));
  const [amount, setAmount] = useState(""), [day, setDay] = useState(today), [note, setNote] = useState("");
  const [tried, setTried] = useState(false), [done, setDone] = useState("");
  const { busy, error, setError, run } = useCall();
  const c = customers.find((x) => x.id === from.id), s = suppliers.find((x) => x.id === to.id), n = parseRupees(amount) ?? 0;
  const problem = !c ? "Choose the party from the list" : !s ? "Choose the supplier from the list" : !n ? "Enter the amount" : !day ? "Enter the date" : day > today ? "The date is in the future" : "";
  const typed = () => (setError(null), setDone(""));
  const save = () => run(async () => {
    setTried(true);
    if (problem) return;
    await call("saveDirect", { requestId, customerId: c!.id, supplierId: s!.id, amount: n, day, note });
    setDone(`Saved. ${c!.name} paid ${inr(n)} to ${s!.name}.`);
    setRequestId(newId());
    setFrom({ id: null, text: "" });
    setTo({ id: null, text: "" });
    setAmount("");
    setNote("");
    setTried(false);
    router.refresh();
  });
  /** A supplier's balance is only there for an owner, with the sign turned: below 0 the shop owes them */
  const then = (p: Person | undefined, by: number) => p?.balance !== undefined && <p className="hint mt-1.5">{owesText(p.balance)}{n > 0 && `, then ${owesText(p.balance + by).toLowerCase()}`}</p>;
  return (
    <form className="max-w-[720px] space-y-4" onSubmit={(e) => (e.preventDefault(), save())}>
      {done && <Note kind="good" role="status">{done}</Note>}
      <p className="hint text-[15px]">For money a party gave straight to one of your suppliers. The party owes you less, and you owe the supplier less. It is not counted as cash or bank money. If they paid you, use <Link className="font-semibold text-ink underline underline-offset-2" href="/payments">Money received</Link>.</p>
      <div className="grid gap-4 md:grid-cols-2">
        <div><PersonPicker label="Party who paid" showLabel people={customers} text={from.text} placeholder="Name or phone" invalid={tried && !c} onText={(text) => (typed(), setFrom({ id: null, text }))} onPick={(p) => (typed(), setFrom({ id: p.id, text: p.name }))} />{then(c, -n)}</div>
        <div><PersonPicker label="Supplier who got it" showLabel people={suppliers} text={to.text} placeholder="Name or phone" invalid={tried && !s} onText={(text) => (typed(), setTo({ id: null, text }))} onPick={(p) => (typed(), setTo({ id: p.id, text: p.name }))} />{then(s, n)}</div>
        <Field label="Amount"><Rupees className="font-semibold" value={amount} placeholder="0" bad={tried && !n} onChange={(e) => (typed(), setAmount(e.target.value))} /></Field>
        <Field label="Date"><input type="date" className="field" value={day} max={today} onChange={(e) => (typed(), setDay(e.target.value))} /></Field>
      </div>
      <Field label="Note"><input className="field" value={note} maxLength={200} onChange={(e) => (typed(), setNote(e.target.value))} /></Field>
      <Problem error={error} />
      {tried && !error && problem && <Problem>{problem}</Problem>}
      <button className="btn btn-main min-h-[58px] max-md:w-full" disabled={busy}>{busy ? "Saving" : `Save${n ? `, ${inr(n)}` : ""}`}</button>
    </form>
  );
}
