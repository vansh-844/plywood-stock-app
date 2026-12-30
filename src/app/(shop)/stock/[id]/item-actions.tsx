"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { count } from "@/lib/labels";
import { parseQty } from "@/lib/money";
import { Field, Problem } from "@/ui/bits";
import { call, useCall } from "@/ui/call";
import { Confirm, Dialog } from "@/ui/dialog";
import { Num } from "@/ui/fields";

const REASONS = ["Miscounted", "Broken", "Lost", "Used in shop", "Other"] as const;

export function CorrectStock({ id, name, qty, word }: { id: string; name: string; qty: number; word: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false), [text, setText] = useState(""), [reason, setReason] = useState<(typeof REASONS)[number] | null>(null), [note, setNote] = useState("");
  const { busy, error, run } = useCall();
  const counted = parseQty(text), diff = counted === null ? 0 : Math.round((counted - qty) * 1000) / 1000;
  return (
    <>
      <button type="button" className="btn" onClick={() => (setText(""), setReason(null), setNote(""), setOpen(true))}>Correct</button>
      {open && (
        <Dialog title={name} onClose={() => setOpen(false)}>
          <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), reason && counted !== null && run(async () => (await call("correctStock", { stockItemId: id, counted, reason, note }), setOpen(false), router.refresh())))}>
            <p>The app says {count(qty, word)}.</p>
            <Field label="How many are really there?" hint={diff ? `${Math.abs(diff)} ${diff > 0 ? "more" : "less"} than the app says` : undefined}><Num className="text-[22px] font-bold" value={text} onChange={(e) => setText(e.target.value)} autoFocus /></Field>
            <fieldset><legend className="label">Why?</legend><div className="flex flex-wrap gap-2">{REASONS.map((r) => <button key={r} type="button" className="chip" aria-pressed={reason === r} onClick={() => setReason(r)}>{r}</button>)}</div></fieldset>
            <Field label={reason === "Other" ? "Note" : "Note, if useful"}><input className="field" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            <Problem error={error} />
            <button className="btn btn-main min-h-[58px] w-full" disabled={busy || !reason || !diff}>{busy ? "Saving" : counted === null ? "Save the count" : `Set to ${count(counted, word)}`}</button>
          </form>
        </Dialog>
      )}
    </>
  );
}

export function StopSelling({ id, active, name }: { id: string; active: boolean; name: string }) {
  const router = useRouter();
  const { busy, error, run } = useCall();
  const [sure, setSure] = useState(false);
  const change = () => run(async () => (await call("setProductActive", { id, active: !active }), router.refresh()));
  return (
    <>
      <button type="button" className="btn md:bg-transparent md:hover:bg-soft2" disabled={busy} onClick={() => (active ? setSure(true) : change())}>{active ? "Stop selling" : "Sell again"}</button>
      {sure && <Confirm title={`Stop selling ${name}?`} button="Stop selling" onYes={change} onClose={() => setSure(false)}>It stays in old bills and you can bring it back.</Confirm>}
      <Problem error={error} />
    </>
  );
}
