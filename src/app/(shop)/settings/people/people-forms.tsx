"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { showTime } from "@/lib/dates";
import { pct } from "@/lib/labels";
import { inr, parseRupees, toInput } from "@/lib/money";
import type { Device, Worker } from "@/server/queries";
import type { StaffRow } from "@/server/summary";
import { Empty, Field, H2, Problem, Words } from "@/ui/bits";
import { call, useCall } from "@/ui/call";
import { Confirm, Dialog } from "@/ui/dialog";
import { Num, Rupees } from "@/ui/fields";
import { Avatar, Icon, Pic } from "@/ui/icons";

export function People({ workers, staff, devices, here }: { workers: Worker[]; staff: StaffRow[]; devices: Device[]; here: string | null }) {
  const router = useRouter();
  const [edit, setEdit] = useState<Worker | "new" | null>(null), [label, setLabel] = useState(""), [code, setCode] = useState<{ code: string; label: string } | null>(null), [remove, setRemove] = useState<Device | null>(null);
  const { busy, error, run } = useCall();
  return (
    <>
      <section>
        <H2 right={<button type="button" className="btn" onClick={() => setEdit("new")}><Icon name="plus" size={19} />Add a worker</button>}>Workers</H2>
        {workers.length ? <div className="list">{workers.map((w) => (
          <button key={w.id} type="button" className="row" onClick={() => setEdit(w)}>
            <Avatar name={w.name} /><Words name={w.name} sub={[`Prices down to ${pct(w.maxDiscountBp)} below normal`, w.maxCreditPerBill !== null && `credit up to ${inr(w.maxCreditPerBill)} a bill`, w.canPayOut && "can pay money out"].filter(Boolean).join(", ")} tags={!w.active && <span className="tag">Cannot sign in</span>} /><Icon name="next" size={18} weight={2.2} className="text-muted" />
          </button>
        ))}</div> : <Empty icon="customers">No workers yet. Add each person, so you can see who did what.</Empty>}
      </section>
      <Staff staff={staff} />
      <section>
        <h2>Phones and laptops</h2>
        <p className="hint mt-1">Workers can only sign in on these. If a phone is lost, remove it here.</p>
        <div className="list">{devices.map((d) => (
          <div key={d.id} className="row"><Pic name={/laptop|computer|desktop|pc\b/i.test(d.label) ? "laptop" : "device"} /><Words name={<>{d.label}{d.id === here && " (this one)"}</>} sub={d.last ? `Last signed in ${showTime(d.last)}` : `Added ${showTime(d.at)}`} />
            {d.id !== here && <button type="button" className="btn btn-bad" disabled={busy} onClick={() => setRemove(d)}>Remove</button>}</div>
        ))}</div>
        <Problem error={error} />
        {code ? (
          <div className="panel mt-4 space-y-3 text-center" role="status"><p className="font-medium">Open this app on {code.label} and type</p><p className="text-[44px] leading-[1.1] font-bold tracking-widest">{code.code}</p><p className="hint">Works once, for 15 minutes</p><button type="button" className="btn btn-big btn-white w-full" onClick={() => (setCode(null), router.refresh())}>Done</button></div>
        ) : (
          <form className="mt-4 flex flex-wrap items-end gap-2.5" onSubmit={(e) => (e.preventDefault(), run(async () => (setCode({ ...(await call("makeDeviceCode", { label })), label }), setLabel(""))))}>
            <Field className="min-w-[200px] flex-1" label="Add a phone or laptop"><input className="field" placeholder="Like Suresh's phone" maxLength={60} value={label} onChange={(e) => setLabel(e.target.value)} /></Field><button className="btn min-h-[52px]" disabled={busy || !label.trim()}>Get a code</button>
          </form>
        )}
      </section>
      {remove && <Confirm title={`Remove ${remove.label}?`} button="Remove" onClose={() => setRemove(null)} onYes={() => run(async () => (await call("removeDevice", { id: remove.id }), router.refresh()))}>Nobody can use it until it is added again.</Confirm>}
      {edit && <Dialog title={edit === "new" ? "New worker" : edit.name} onClose={() => setEdit(null)}><WorkerForm w={edit === "new" ? null : edit} onSaved={() => (setEdit(null), router.refresh())} /></Dialog>}
    </>
  );
}

/** Everyone who gets a salary. Who signs in is also under Workers, with the same name. */
function Staff({ staff }: { staff: StaffRow[] }) {
  const router = useRouter(), { busy, error, setError, run } = useCall();
  const [edit, setEdit] = useState<{ id: string | null; name: string; active: boolean; signsIn: boolean } | null>(null);
  return (
    <section>
      <H2 right={<button type="button" className="btn" onClick={() => (setError(null), setEdit({ id: null, name: "", active: true, signsIn: false }))}><Icon name="plus" size={19} />Add a person</button>}>Salary and advances</H2>
      <p className="hint mt-1">Everyone the shop pays, also those who never sign in. Salaries and advances are written on Today, under Add entry.</p>
      <div className="list">{staff.map((s) => (
        <button key={s.id} type="button" className="row" onClick={() => (setError(null), setEdit(s))}><Avatar name={s.name} /><Words name={s.name} sub={s.advance ? `Advance open ${inr(s.advance)}` : "No advance open"} tags={!s.active && <span className="tag">Not working here</span>} /><Icon name="next" size={18} weight={2.2} className="text-muted" /></button>
      ))}</div>
      {edit && (
        <Dialog title={edit.id ? edit.name || "Name" : "New person"} onClose={() => setEdit(null)}>
          <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), run(async () => { await call("saveStaff", { id: edit.id, name: edit.name, active: edit.active }); setEdit(null); router.refresh(); }))}>
            {edit.signsIn ? <p className="hint">{edit.name} signs in, so the name is changed under Workers.</p> : <Field label="Name"><input className="field" required maxLength={120} value={edit.name} autoComplete="off" onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>}
            {edit.id && <label className="flex min-h-12 items-center gap-3 font-medium"><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />Works here</label>}
            <Problem error={error} />
            <button className="btn btn-main min-h-[58px] w-full" disabled={busy || !edit.name.trim()}>{busy ? "Saving" : "Save"}</button>
          </form>
        </Dialog>
      )}
    </section>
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
      <Field label="How far below the normal price they can sell, %" hint="Beyond this they need your PIN or your OK"><Num value={v.discount} bad={off === null || off > 10_000} onChange={(e) => setV({ ...v, discount: e.target.value })} /></Field>
      <Field label="Credit they can give on one bill" hint="Empty means up to the party's own limit"><Rupees value={v.credit} placeholder="" onChange={(e) => setV({ ...v, credit: e.target.value })} /></Field>
      <label className="flex min-h-12 items-center gap-3 font-medium"><input type="checkbox" checked={v.payOut} onChange={(e) => setV({ ...v, payOut: e.target.checked })} />Can enter money paid out and give refunds</label>
      {w && <label className="flex min-h-12 items-center gap-3 font-medium"><input type="checkbox" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} />Can sign in</label>}
      <Problem error={error} />
      <button className="btn btn-main min-h-[58px] w-full" disabled={busy || bad || !v.name.trim() || (!w && v.pin.length < 4)}>{busy ? "Saving" : "Save"}</button>
    </form>
  );
}
