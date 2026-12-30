"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { inr, parseRupees } from "@/lib/money";
import { Field, Problem } from "@/ui/bits";
import { call, newId, useCall } from "@/ui/call";
import { Dialog } from "@/ui/dialog";
import { Rupees } from "@/ui/fields";

const WHY = ["Freight", "Small difference", "Old mistake"];

/** Owner only. Changes what a party owes, or what the shop owes a supplier, when no money moved. */
export function ChangeBalance(p: { kind: "customer" | "supplier"; id: string; name: string; balance: number; today: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-big btn-white" onClick={() => setOpen(true)}>Change the balance</button>
      {open && <Box {...p} onClose={() => setOpen(false)} />}
    </>
  );
}

function Box({ kind, id, name, balance, today, onClose }: Parameters<typeof ChangeBalance>[0] & { onClose: () => void }) {
  const router = useRouter(), party = kind === "customer";
  const [requestId] = useState(newId), [less, setLess] = useState(true), [amount, setAmount] = useState(""), [day, setDay] = useState(today), [reason, setReason] = useState("");
  const { busy, error, run } = useCall();
  const n = parseRupees(amount) ?? 0, after = balance + (less ? -n : n);
  const say = (b: number) => (party ? (b < 0 ? `The shop owes them ${inr(-b)}` : `They owe ${inr(b)}`) : b < 0 ? `They owe the shop ${inr(-b)}` : `The shop owes them ${inr(b)}`);
  return (
    <Dialog title={`Change the balance of ${name}`} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), run(async () => {
        await call("changeBalance", { requestId, customerId: party ? id : null, supplierId: party ? null : id, amount: less ? -n : n, day, reason });
        onClose();
        router.refresh();
      }))}>
        <p className="hint text-[15px]">Only when no money moved. For cash, UPI, bank or cheque, use Payments.</p>
        <div role="group" aria-label="Which way" className="grid grid-cols-2 gap-2">
          {[true, false].map((x) => <button key={String(x)} type="button" className="opt" aria-pressed={less === x} onClick={() => setLess(x)}>{party ? (x ? "They owe less" : "They owe more") : x ? "The shop owes less" : "The shop owes more"}</button>)}
        </div>
        <Field label="By how much"><Rupees className="text-xl font-bold" value={amount} placeholder="0" autoFocus bad={!!amount && !n} onChange={(e) => setAmount(e.target.value)} /></Field>
        <div className="flex flex-wrap gap-2">{WHY.map((r) => <button key={r} type="button" className="chip" aria-pressed={reason === r} onClick={() => setReason(r)}>{r}</button>)}</div>
        <Field label="Why"><input className="field" value={reason} required minLength={3} maxLength={200} onChange={(e) => setReason(e.target.value)} /></Field>
        <Field label="Date"><input type="date" className="field" value={day} max={today} required onChange={(e) => setDay(e.target.value)} /></Field>
        <p aria-live="polite" className="font-medium">{say(balance)} now.{n > 0 && <> After this: <strong>{say(after)}</strong></>}</p>
        <Problem error={error} />
        <div className="flex gap-2.5"><button className="btn btn-main flex-1" disabled={busy || !n || !day || reason.trim().length < 3}>{busy ? "Saving" : "Save the change"}</button><button type="button" className="btn btn-big" onClick={onClose}>Go back</button></div>
      </form>
    </Dialog>
  );
}
