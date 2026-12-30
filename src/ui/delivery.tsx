"use client";
import { useState } from "react";
import type { DraftDelivery } from "@/lib/draft";
import { phoneText } from "@/lib/labels";
import { findPeople } from "@/lib/search";
import type { Driver } from "@/server/queries";
import { Field, Problem } from "./bits";
import { call, useCall } from "./call";
import { Combo } from "./combo";
import { Dialog } from "./dialog";
import { Icon, Pic } from "./icons";

/** When and where the goods go, and who drives them. Every part can stay empty. */
export function DeliveryFields({ value: v, onChange, drivers }: { value: DraftDelivery; onChange: (v: DraftDelivery) => void; drivers: Driver[] }) {
  const [text, setText] = useState(""), [made, setMade] = useState<Driver[]>([]);
  const [form, setForm] = useState<{ driver: Driver | null; typed: string } | null>(null);
  const all = [...made, ...drivers.filter((d) => !made.some((m) => m.id === d.id))], driver = all.find((d) => d.id === v.driverId);
  const pick = (d: Driver, vehicle = d.vehicles[0] ?? "") => (setText(""), onChange({ ...v, driverId: d.id, vehicle }));
  return (
    <div className="space-y-4">
      <Field label="Delivery date"><input className="field" type="date" value={v.date} onChange={(e) => onChange({ ...v, date: e.target.value })} /></Field>
      <Field label="Delivery at" hint="Site or address"><input className="field" value={v.at} maxLength={200} onChange={(e) => onChange({ ...v, at: e.target.value })} autoComplete="off" /></Field>
      {driver ? (
        <div>
          <span className="label">Driver</span>
          <div className="flex items-center gap-3 rounded-xl bg-[var(--fill)] p-2.5">
            <Pic name="truck" />
            <span className="min-w-0 flex-1"><span className="name break-words">{driver.name}</span><span className="hint block">{phoneText(driver.phone) || "No phone number"}</span></span>
            <button type="button" className="btn" onClick={() => onChange({ ...v, driverId: null, vehicle: "" })}>Change</button>
          </div>
          <div role="group" aria-label="Vehicle" className="mt-2.5 flex flex-wrap gap-2">
            {driver.vehicles.map((n) => <button key={n} type="button" className="chip" aria-pressed={v.vehicle === n} onClick={() => onChange({ ...v, vehicle: v.vehicle === n ? "" : n })}>{n}</button>)}
            <button type="button" className="chip" onClick={() => setForm({ driver, typed: "" })}><Icon name="plus" size={17} />Add a vehicle</button>
          </div>
        </div>
      ) : (
        <Combo icon="truck" label="Driver" showLabel text={text} onText={setText} placeholder="Name or phone number" options={text.trim() ? findPeople(text, all, 7) : all.slice(0, 5)} keyOf={(d) => d.id} onPick={(d) => pick(d)}
          extra={{ label: text.trim() ? `Add ${text.trim()} as a new driver` : "Add a new driver", onPick: () => setForm({ driver: null, typed: text.trim() }) }}
          render={(d) => <span className="flex items-center gap-3"><Pic name="truck" /><span className="min-w-0 flex-1"><span className="name truncate">{d.name}</span><span className="hint block">{[phoneText(d.phone), ...d.vehicles].filter(Boolean).join(", ") || "No vehicle yet"}</span></span></span>} />
      )}
      {form && <Dialog title={form.driver ? `Another vehicle for ${form.driver.name}` : "New driver"} onClose={() => setForm(null)}>
        <DriverForm {...form} onSaved={(d, vehicle) => (setMade([d, ...made.filter((m) => m.id !== d.id)]), pick(d, vehicle), setForm(null))} />
      </Dialog>}
    </div>
  );
}

function DriverForm({ driver, typed, onSaved }: { driver: Driver | null; typed: string; onSaved: (d: Driver, vehicle: string) => void }) {
  const isPhone = /^[\d\s+-]{5,}$/.test(typed);
  const [name, setName] = useState(driver?.name ?? (isPhone ? "" : typed)), [phone, setPhone] = useState(driver?.phone ?? (isPhone ? typed : "")), [vehicle, setVehicle] = useState("");
  const { busy, error, run } = useCall();
  return (
    <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), e.stopPropagation(), run(async () => {
      const d = await call("saveDriver", { id: driver?.id ?? null, name, phone, vehicle }), plain = vehicle.toUpperCase().replace(/[^A-Z0-9]/g, "");
      onSaved(d, plain || (d.vehicles[0] ?? ""));
    }))}>
      {!driver && <>
        <Field label="Name"><input className="field" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} autoFocus={!name} autoComplete="off" /></Field>
        <Field label="Phone number"><input className="field" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={16} autoFocus={!!name} autoComplete="off" /></Field>
      </>}
      <Field label="Vehicle number" hint="Like DL 1LX 4521"><input className="field uppercase" value={vehicle} onChange={(e) => setVehicle(e.target.value)} required={!!driver} maxLength={20} autoFocus={!!driver} autoComplete="off" /></Field>
      <Problem error={error} />
      <button className="btn btn-main w-full" disabled={busy || !name.trim() || (!!driver && !vehicle.trim())}>{busy ? "Saving" : driver ? "Save vehicle" : "Save driver"}</button>
    </form>
  );
}
