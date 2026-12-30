"use client";
import { useState } from "react";
import { STATES } from "@/lib/gst";
import { phoneText } from "@/lib/labels";
import { inr, parseRupees, toInput } from "@/lib/money";
import { findPeople } from "@/lib/search";
import { Field, More, Problem } from "./bits";
import { call, useCall } from "./call";
import { Combo } from "./combo";
import { Dialog } from "./dialog";
import { Rupees } from "./fields";
import { Avatar, Pic } from "./icons";

export type Person = { kind: "customer" | "supplier"; id: string; name: string; phone: string; balance?: number };

export const owesText = (n: number) => (n > 0 ? `Owes ${inr(n)}` : n < 0 ? `Shop owes them ${inr(-n)}` : "Owes nothing");

/** Finds a customer or supplier by any word of the name or by phone number. */
export function PersonPicker({ people, text, onText, onPick, onNew, label, showLabel, placeholder, invalid, inputRef, autoFocus, onKey, newWord = "customer" }: {
  people: Person[]; text: string; onText: (t: string) => void; onPick: (p: Person) => void; onNew?: (typed: string) => void; label: string; showLabel?: boolean; placeholder?: string; invalid?: boolean;
  inputRef?: React.Ref<HTMLInputElement>; autoFocus?: boolean; onKey?: (e: React.KeyboardEvent<HTMLInputElement>) => void; newWord?: string;
}) {
  const found = text.trim() ? findPeople(text, people, 7) : people.slice(0, 5);
  return (
    <Combo icon="user" label={label} showLabel={showLabel} text={text} onText={onText} placeholder={placeholder} invalid={invalid} inputRef={inputRef} autoFocus={autoFocus} onKey={onKey}
      options={found} keyOf={(p) => p.kind + p.id} onPick={onPick}
      extra={onNew && text.trim() ? { label: `Add ${text.trim()} as a new ${newWord}`, onPick: () => onNew(text.trim()) } : undefined}
      render={(p) => (
        <span className="flex items-center gap-3">
          {p.kind === "supplier" ? <Pic name="truck" /> : <Avatar name={p.name} />}
          <span className="min-w-0 flex-1"><span className="name truncate">{p.name}</span><span className="hint block">{p.kind === "supplier" ? "Supplier" : phoneText(p.phone) || "No phone number"}</span></span>
          {!!p.balance && <span className="max-w-[120px] shrink-0 text-right text-[14.5px] leading-tight font-semibold">{owesText(p.balance)}</span>}
        </span>
      )} />
  );
}

export type CustomerValues = { id: string | null; name: string; phone: string; address: string; gstin: string; stateCode: string; creditLimit?: number; opening?: number };
const splitTyped = (t: string) => (/^[\d\s+-]{5,}$/.test(t) ? { name: "", phone: t } : { name: t, phone: "" });

/** New or changed customer. Short on purpose: only the name is needed. */
export function CustomerForm({ start, owner, shopState, defaultLimit, onSaved, onCancel, page }: {
  start: Partial<CustomerValues> & { typed?: string }; owner: boolean; shopState: string; defaultLimit?: number; onSaved: (c: { id: string; name: string; phone: string; address: string; gstin: string | null; stateCode: string | null }) => void; onCancel?: () => void;
  /** On a page of its own the button stays above the menu */
  page?: boolean;
}) {
  const [v, setV] = useState({
    ...splitTyped(start.typed ?? ""), ...(start.name !== undefined && { name: start.name, phone: start.phone ?? "" }), address: start.address ?? "", gstin: start.gstin ?? "", stateCode: start.stateCode ?? "",
    limit: toInput(start.creditLimit ?? defaultLimit ?? 0) || "0", opening: start.opening ? toInput(Math.abs(start.opening)) : "", advance: (start.opening ?? 0) < 0, openingDate: "",
  });
  const { busy, error, run, setError } = useCall();
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => (setV({ ...v, [k]: e.target.value }), setError(null));
  const limit = parseRupees(v.limit || "0"), opening = parseRupees(v.opening || "0");
  const main = `btn btn-main ${page ? "" : "flex-1"}`;
  const save = (again: boolean) => run(async () => {
    const { id } = await call("saveCustomer", {
      id: start.id ?? null, name: v.name, phone: v.phone, address: v.address, gstin: v.gstin, stateCode: v.stateCode || null, again,
      ...(owner && { creditLimit: limit!, opening: v.advance ? -opening! : opening!, openingDate: v.openingDate || null }),
    });
    const gstin = v.gstin.replace(/\s/g, "").toUpperCase() || null;
    onSaved({ id, name: v.name.trim(), phone: v.phone.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, ""), address: v.address.trim(), gstin, stateCode: gstin?.slice(0, 2) ?? (v.stateCode || null) });
  });
  return (
    <form className={page ? "page" : "space-y-4"} onSubmit={(e) => (e.preventDefault(), e.stopPropagation(), save(false))}>
      <Field label="Name"><input className="field" value={v.name} onChange={set("name")} required maxLength={120} autoFocus={!start.id && !v.name} autoComplete="off" /></Field>
      <Field label="Phone number" hint="Tells apart two people with the same name"><input className="field" type="tel" value={v.phone} onChange={set("phone")} maxLength={16} autoFocus={!start.id && !!v.name} autoComplete="off" /></Field>
      <Field label="Address"><textarea className="field" rows={2} value={v.address} onChange={set("address")} maxLength={300} /></Field>
      <More title="GST number or another state" open={!!v.gstin || (!!v.stateCode && v.stateCode !== shopState)}>
          <Field label="GST number" hint="Only if they are a registered business"><input className="field uppercase" value={v.gstin} onChange={set("gstin")} maxLength={20} autoComplete="off" /></Field>
          {!v.gstin && <Field label="State">
            <select className="field" value={v.stateCode || shopState} onChange={set("stateCode")}>{Object.entries(STATES).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select>
          </Field>}
      </More>
      {owner && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Credit limit" hint="Bills stop above this. 0 means no credit"><Rupees value={v.limit} onChange={set("limit")} bad={limit === null} /></Field>
          <Field label="Dues from before this app" hint={start.id ? "Changing this is kept in the history" : "What they owed on the first day"}><Rupees value={v.opening} onChange={set("opening")} bad={opening === null} placeholder="0" /></Field>
          {!!opening && <>
            <label className="flex min-h-12 items-center gap-3 font-medium"><input type="checkbox" checked={v.advance} onChange={(e) => setV({ ...v, advance: e.target.checked })} />The shop owes them this</label>
            <Field label="Since" hint="For how old the dues are"><input type="date" className="field" value={v.openingDate} onChange={set("openingDate")} /></Field>
          </>}
        </div>
      )}
      <Problem error={error} />
      <div className={page ? "bar" : "flex gap-2.5"}>
        {error?.code === "repeat" ? <button type="button" className={main} onClick={() => save(true)} disabled={busy}>Save anyway</button>
          : <button className={main} disabled={busy || !v.name.trim() || limit === null || opening === null}>{busy ? "Saving" : "Save customer"}</button>}
        {onCancel && <button type="button" className="btn btn-big" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

export function SupplierForm({ start, onSaved, onCancel }: {
  start: { id?: string; name?: string; phone?: string; address?: string; gstin?: string | null }; onSaved: (s: { id: string; name: string; phone: string }) => void; onCancel?: () => void;
}) {
  const [v, setV] = useState({ name: start.name ?? "", phone: start.phone ?? "", address: start.address ?? "", gstin: start.gstin ?? "" });
  const { busy, error, run } = useCall();
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  return (
    <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), e.stopPropagation(), run(async () => onSaved({ id: (await call("saveSupplier", { id: start.id ?? null, ...v })).id, name: v.name.trim(), phone: v.phone })))}>
      <Field label="Name"><input className="field" value={v.name} onChange={set("name")} required maxLength={120} autoFocus={!v.name} autoComplete="off" /></Field>
      <Field label="Phone number"><input className="field" type="tel" value={v.phone} onChange={set("phone")} maxLength={16} autoComplete="off" /></Field>
      <Field label="Address"><textarea className="field" rows={2} value={v.address} onChange={set("address")} maxLength={300} /></Field>
      <Field label="GST number"><input className="field uppercase" value={v.gstin} onChange={set("gstin")} maxLength={20} autoComplete="off" /></Field>
      <Problem error={error} />
      <div className="flex gap-2.5"><button className="btn btn-main flex-1" disabled={busy || !v.name.trim()}>{busy ? "Saving" : "Save supplier"}</button>{onCancel && <button type="button" className="btn btn-big" onClick={onCancel}>Cancel</button>}</div>
    </form>
  );
}

/** Asks why, and the owner's PIN when a worker needs it. Used for every cancel. */
export function ReasonDialog({ title, note, button, reasons, askPin, onSave, onClose }: {
  title: string; note?: React.ReactNode; button: string; reasons: string[]; askPin?: boolean; onSave: (reason: string, pin: string | null) => Promise<void>; onClose: () => void;
}) {
  const [reason, setReason] = useState(""), [pin, setPin] = useState("");
  const { busy, error, run } = useCall();
  const needPin = askPin || error?.code === "pin";
  return (
    <Dialog title={title} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), run(() => onSave(reason, pin || null)))}>
        {note}
        <div className="flex flex-wrap gap-2">{reasons.map((r) => <button key={r} type="button" className="chip" aria-pressed={reason === r} onClick={() => setReason(r)}>{r}</button>)}</div>
        <Field label="Why"><input className="field" value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} maxLength={200} /></Field>
        {needPin && <PinBox value={pin} onChange={setPin} />}
        <Problem error={error} />
        <div className="flex gap-2.5"><button className="btn btn-out flex-1" disabled={busy || reason.trim().length < 3}>{busy ? "Saving" : button}</button><button type="button" className="btn btn-big" onClick={onClose}>Go back</button></div>
      </form>
    </Dialog>
  );
}
export const PinBox = ({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) => (
  <Field label="Owner's PIN" hint="The owner types it here">
    <input className="field tracking-[0.3em]" type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))} autoFocus={autoFocus} />
  </Field>
);
