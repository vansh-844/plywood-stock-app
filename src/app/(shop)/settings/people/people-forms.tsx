"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { showTime } from "@/lib/dates";
import { pct } from "@/lib/labels";
import { inr, parseRupees, toInput } from "@/lib/money";
import type { Device, Worker } from "@/server/queries";
import { Empty, Field, Problem } from "@/ui/bits";
import { call, useCall } from "@/ui/call";
import { Dialog } from "@/ui/dialog";
import { Num, Rupees } from "@/ui/fields";

export function People({ workers, devices, here }: { workers: Worker[]; devices: Device[]; here: string | null }) {
  const router = useRouter();
  const [edit, setEdit] = useState<Worker | "new" | null>(null), [label, setLabel] = useState(""), [code, setCode] = useState<{ code: string; label: string } | null>(null);
  const { busy, error, run } = useCall();
  return (
    <>
      <section className="space-y-2">
        <div className="flex items-center justify-between"><h2>Workers</h2><button type="button" className="btn" onClick={() => setEdit("new")}>Add a worker</button></div>
        {workers.length ? <div className="list">{workers.map((w) => (
          <button key={w.id} type="button" className="row" onClick={() => setEdit(w)}>
            <span className="flex-1"><span className="block font-medium">{w.name}</span><span className="hint block">{[`Discount up to ${pct(w.maxDiscountBp)}`, w.maxCreditPerBill !== null && `credit up to ${inr(w.maxCreditPerBill)} a bill`, w.canPayOut && "can pay money out"].filter(Boolean).join(", ")}</span></span>
            {!w.active && <span className="tag">Cannot sign in</span>}<span className="font-semibold text-blue">Change</span>
          </button>
        ))}</div> : <Empty>No workers yet. Add each person, so you can see who did what.</Empty>}
      </section>
      <section className="space-y-2">
        <h2>Phones and laptops</h2>
        <p className="hint">Workers can only sign in on these. If a phone is lost, remove it here.</p>
        <div className="list">{devices.map((d) => (
          <div key={d.id} className="row"><span className="flex-1"><span className="block font-medium">{d.label}{d.id === here && " (this one)"}</span><span className="hint block">{d.last ? `Last signed in ${showTime(d.last)}` : `Added ${showTime(d.at)}`}</span></span>
            {d.id !== here && <button type="button" className="btn btn-small btn-bad" disabled={busy} onClick={() => window.confirm(`Remove ${d.label}? Nobody can use it until it is added again.`) && run(async () => (await call("removeDevice", { id: d.id }), router.refresh()))}>Remove</button>}</div>
        ))}</div>
        <Problem error={error} />
        {code ? (
          <div className="card space-y-2 text-center" role="status"><p>Open this app on {code.label} and type</p><p className="text-4xl font-semibold tracking-widest">{code.code}</p><p className="hint">Works once, for 15 minutes</p><button type="button" className="btn" onClick={() => (setCode(null), router.refresh())}>Done</button></div>
        ) : (
          <form className="card flex flex-wrap items-end gap-3" onSubmit={(e) => (e.preventDefault(), run(async () => (setCode({ ...(await call("makeDeviceCode", { label })), label }), setLabel(""))))}>
            <Field className="min-w-52 flex-1" label="Add a phone or laptop"><input className="field" placeholder="Like Suresh's phone" maxLength={60} value={label} onChange={(e) => setLabel(e.target.value)} /></Field><button className="btn" disabled={busy || !label.trim()}>Get a code</button>
          </form>
        )}
      </section>
      {edit && <Dialog title={edit === "new" ? "New worker" : edit.name} onClose={() => setEdit(null)}><WorkerForm w={edit === "new" ? null : edit} onSaved={() => (setEdit(null), router.refresh())} /></Dialog>}
    </>
  );
}

function WorkerForm({ w, onSaved }: { w: Worker | null; onSaved: () => void }) {
  const [v, setV] = useState({ name: w?.name ?? "", pin: "", discount: String((w?.maxDiscountBp ?? 500) / 100), credit: w?.maxCreditPerBill == null ? "" : toInput(w.maxCreditPerBill) || "0", payOut: w?.canPayOut ?? false, active: w?.active ?? true });
  const { busy, error, run } = useCall();
  const off = parseRupees(v.discount || "0"), credit = v.credit.trim() ? parseRupees(v.credit) : null, bad = off === null || off > 10_000 || (!!v.credit.trim() && credit === null);
  return (
    <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), run(async () => (await call("saveWorker", { id: w?.id ?? null, name: v.name, pin: v.pin || null, maxDiscountBp: off!, maxCreditPerBill: credit, canPayOut: v.payOut, active: v.active }), onSaved())))}>
      <Field label="Name"><input className="field" required maxLength={120} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} autoComplete="off" /></Field>
      <Field label={w ? "New PIN, only if they forgot it" : "PIN, 4 to 6 digits"}><input className="field" inputMode="numeric" autoComplete="off" maxLength={6} value={v.pin} onChange={(e) => setV({ ...v, pin: e.target.value.replace(/\D/g, "") })} /></Field>
      <Field label="Discount they can give, %" hint="Above this they need your PIN or your OK"><Num value={v.discount} bad={off === null || off > 10_000} onChange={(e) => setV({ ...v, discount: e.target.value })} /></Field>
      <Field label="Credit they can give on one bill" hint="Empty means up to the customer's own limit"><Rupees value={v.credit} placeholder="" onChange={(e) => setV({ ...v, credit: e.target.value })} /></Field>
      <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5" checked={v.payOut} onChange={(e) => setV({ ...v, payOut: e.target.checked })} />Can enter money paid out and give refunds</label>
      {w && <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} />Can sign in</label>}
      <Problem error={error} />
      <button className="btn btn-main w-full" disabled={busy || bad || !v.name.trim() || (!w && v.pin.length < 4)}>{busy ? "Saving" : "Save"}</button>
    </form>
  );
}
