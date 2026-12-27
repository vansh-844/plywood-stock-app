"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { inr, parseRupees, toInput } from "@/lib/money";
import { Field, Problem } from "@/ui/bits";
import { call, useCall } from "@/ui/call";
import { Dialog } from "@/ui/dialog";
import { Rupees } from "@/ui/fields";

type Closing = { openingCash: number; expected: number; counted: number; left: number; note: string; by: string };
const off = (n: number) => (n === 0 ? "Exact" : `${inr(Math.abs(n))} ${n > 0 ? "more" : "less"} than expected`);

/** The cash drawer: what should be in it, and the count at the end of the day. */
export function CloseDay({ day, dayName, start, startKnown, moved, closing }: { day: string; dayName: string; start: number; startKnown: boolean; moved: number; closing: Closing | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [first, setFirst] = useState(startKnown ? toInput(start) || "0" : ""), [counted, setCounted] = useState(""), [left, setLeft] = useState(""), [note, setNote] = useState("");
  const { busy, error, run } = useCall();
  const a = parseRupees(first || "0"), b = parseRupees(counted), c = left.trim() ? parseRupees(left) : b, expected = (a ?? 0) + moved;
  if (closing)
    return (
      <section className="card"><h2>Day closed by {closing.by}</h2>
        <p>Counted {inr(closing.counted)}. {off(closing.counted - closing.expected)}. {inr(closing.left)} left in the drawer.</p>
        {closing.expected !== closing.openingCash + moved && <p className="mt-1 font-medium text-orange">Cash changed after closing. It should now have been {inr(closing.openingCash + moved)}.</p>}
        {closing.note && <p className="hint">{closing.note}</p>}
      </section>
    );
  return (
    <section className="card flex flex-wrap items-center gap-4">
      <div className="min-w-60 flex-1"><p className="hint">Cash that should be in the drawer</p><p className="text-3xl font-semibold tabular-nums" data-testid="drawer">{inr(start + moved)}</p>
        <p className="hint">{startKnown ? `${inr(start)} at the start, ${moved < 0 ? "less" : "plus"} ${inr(Math.abs(moved))} since` : "Not counting what was in it at the start"}</p></div>
      <button type="button" className="btn btn-main" onClick={() => setOpen(true)}>Close the day</button>
      {open && (
        <Dialog title={`Close ${dayName}`} onClose={() => setOpen(false)}>
          <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), run(async () => (await call("closeDay", { day, openingCash: a!, counted: b!, leftInDrawer: c!, note }), setOpen(false), router.refresh())))}>
            <Field label="Cash in the drawer at the start"><Rupees value={first} placeholder="0" bad={a === null} onChange={(e) => setFirst(e.target.value)} /></Field>
            <p className="rounded-xl bg-blue-light px-4 py-3">Should be there now: <strong className="tabular-nums">{inr(expected)}</strong></p>
            <Field label="Cash you counted"><Rupees value={counted} bad={!!counted && b === null} autoFocus onChange={(e) => setCounted(e.target.value)} /></Field>
            {b !== null && <p role="status" className={b === expected ? "good" : "warn"}>{off(b - expected)}</p>}
            <Field label="Left in the drawer for the next day" hint="The rest is taken home or to the bank"><Rupees value={left} placeholder={b !== null ? toInput(b) || "0" : "0"} bad={c === null && !!left} onChange={(e) => setLeft(e.target.value)} /></Field>
            <Field label="Note"><input className="field" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            <Problem error={error} />
            <button className="btn btn-main w-full" disabled={busy || a === null || b === null || c === null}>{busy ? "Saving" : "Close the day"}</button>
          </form>
        </Dialog>
      )}
    </section>
  );
}
