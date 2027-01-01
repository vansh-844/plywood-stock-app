"use client";
import Link from "next/link";
import { useState } from "react";
import { payOf, type Draft, type DraftPay, type Worked } from "@/lib/draft";
import { METHOD_NAME, METHODS, type Method } from "@/lib/labels";
import { inr, parseRupees, rupees, toInput } from "@/lib/money";
import type { SavedBill } from "@/server/actions/bills";
import type { Customer, Held, Shop, Supplier } from "@/server/queries";
import { Answer, Field, Finish, Note, Problem, Words } from "@/ui/bits";
import { call, newId, useCall, wide } from "@/ui/call";
import { Dialog } from "@/ui/dialog";
import { methodKey, Methods, Rupees } from "@/ui/fields";
import { Print, Send } from "@/ui/files";
import { Avatar, Icon } from "@/ui/icons";
import { owesText, PersonPicker } from "@/ui/people";

export type Done = { kind: "saved"; bill: SavedBill; expected: number; phone: string; to: { name: string; amount: number } | null } | { kind: "asked"; id: string; headline: string };

export function HeldList({ held, busy, onOpen, onRemove }: { held: Held[]; busy: boolean; onOpen: (h: Held) => void; onRemove: (h: Held) => void }) {
  return (
    <div className="list">
      {held.map((h) => (
        <div key={h.id} className="row flex-wrap">
          <Avatar name={h.label} />
          <Words className="min-w-[200px]" name={`${h.label}, ${inr(h.total)}`} sub={`By ${h.by}`} tags={<Answer approval={h.approval} />} />
          <span className="flex gap-2 max-md:pl-[55px]">
            <button type="button" className="btn" onClick={() => onOpen(h)} disabled={busy}>Open</button>
            <button type="button" className="btn btn-ghost" onClick={() => onRemove(h)} disabled={busy}>Remove</button>
          </span>
        </div>
      ))}
    </div>
  );
}

const GiveBack = ({ amount }: { amount: number }) => (
  <p className="flex items-center justify-between rounded-2xl bg-good px-4 py-3.5 font-bold text-good-ink"><span className="text-lg">Give back</span>{" "}<span className="text-[28px] leading-none tracking-tight tabular-nums">{inr(amount)}</span></p>
);

/** The quiet line next to Save: how they pay, and what it does to their account. */
export function payWords(d: Draft, w: Worked, customer: Customer | null): { title: string; sub: string } {
  const ways = [...(d.supplier ? [`Paid to ${d.supplier.id ? d.supplier.text : "supplier"}${w.toSupplier && w.bill && w.toSupplier < w.bill.total ? ` ${inr(w.toSupplier)}` : ""}`] : []),
    ...payOf(d).map((p, i) => (d.supplier && !w.typedPays[i] ? "" : `${METHOD_NAME[p.method]} ${inr(w.typedPays[i])}`))].filter(Boolean).join(", ");
  return {
    title: !ways ? "On credit" : w.credit && !d.walkIn ? `${ways}, rest on credit` : ways,
    sub: w.change ? `Give back ${inr(w.change)}` : w.payProblem || (customer && w.bill && w.credit ? `Will owe ${inr(customer.balance + w.credit)} after this bill` : ways ? "Pays in full" : "Usual for every bill"),
  };
}

/** Credit is chosen already. Only opened when they pay something now. */
export function PayBox({ d, w, customer, suppliers, onChange: set, onClose }: { d: Draft; w: Worked; customer: Customer | null; suppliers: Supplier[]; onChange: (more: Partial<Draft>) => void; onClose: () => void }) {
  const onChange = (next: DraftPay[]) => set({ pay: next, supplier: null }), sup = d.supplier, total = w.bill?.total ?? 0, rest = total - w.toSupplier;
  const change = (more: Partial<NonNullable<Draft["supplier"]>>) => set({ supplier: { ...sup!, ...more } });
  const pay = payOf(d), one = pay.length === 1 ? pay[0] : null;
  const way = (method: Method) => {
    onChange([{ method, amount: pay[0]?.amount ?? "", note: one?.method === method ? one.note : "" }]);
    if (wide()) requestAnimationFrame(() => document.getElementById("pay-0")?.focus());
  };
  return (
    <Dialog title="How do they pay?" onClose={onClose}>
      <form className="space-y-3.5" onSubmit={(e) => (e.preventDefault(), e.stopPropagation(), onClose())}>
        {(sup || pay.length < 2) && (
          <div className="grid grid-cols-4 gap-2">
            {!d.walkIn && <button type="button" className="opt col-span-4" aria-pressed={!sup && !pay.length} onClick={() => onChange([])}><span>On credit</span><small>Nothing now, all of it on their account</small></button>}
            {METHODS.map((m) => <button key={m} type="button" className="opt min-h-[52px] items-center px-1" aria-pressed={!sup && one?.method === m} onClick={() => way(m)}>{METHOD_NAME[m]}</button>)}
            <button type="button" className="opt col-span-4" aria-pressed={!!sup} onClick={() => !sup && set({ pay: [], supplier: { id: null, text: "", amount: "", note: "" } })}><span>Paid to supplier</span><small>The customer paid our supplier directly</small></button>
          </div>
        )}
        {sup && <>
          <PersonPicker label="Which supplier?" showLabel people={suppliers.map((s) => ({ kind: "supplier" as const, id: s.id, name: s.name, phone: s.phone }))} text={sup.text} placeholder="Supplier name" autoFocus={wide() && !sup.id} invalid={!!sup.text && !sup.id}
            onText={(text) => change({ text, id: null })} onPick={(p) => change({ id: p.id, text: p.name })} />
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="Amount"><Rupees value={sup.amount} bad={w.toSupplier > total} placeholder={rupees(sup.amount.trim() ? 0 : total)} onChange={(e) => change({ amount: e.target.value })} /></Field>
            <Field label="Note"><input className="field" value={sup.note} maxLength={200} placeholder="Like UPI number" onChange={(e) => change({ note: e.target.value })} /></Field>
          </div>
          {rest > 0 && w.toSupplier > 0 && (
            <div role="group" aria-label="The rest"><span className="label">The rest, {inr(rest)}</span>
              <div className="flex flex-wrap gap-2">
                {!d.walkIn && <button type="button" className="chip" aria-pressed={!pay.length} onClick={() => set({ pay: [] })}>On credit</button>}
                {METHODS.map((m) => <button key={m} type="button" className="chip" aria-pressed={pay[0]?.method === m} onClick={() => set({ pay: [{ method: m, amount: "", note: "" }] })}>{METHOD_NAME[m]}</button>)}
              </div>
            </div>
          )}
          {!w.payProblem && w.toSupplier > 0 && <Note kind="good" role="status">The shop owes {sup.text} {inr(w.toSupplier)} less. {rest > 0 ? "That part does not go" : "Nothing goes"} in the drawer or the bank.</Note>}
        </>}
        {!sup && pay.map((p, i) => {
          const change = (more: Partial<DraftPay>) => onChange(pay.map((x, j) => (j === i ? { ...x, ...more } : x)));
          return (
            <div key={i} className={pay.length > 1 ? "tray space-y-3" : "space-y-3"}>
              {i > 0 && <Methods label="Another way to pay" value={p.method} onPick={(method) => change({ method })} />}
              <div className="flex items-end gap-2">
                <Field className="flex-1" label={`${METHOD_NAME[p.method]} received`}>
                  <Rupees id={`pay-${i}`} bad={!!w.payProblem} value={p.amount} placeholder={rupees(p.amount.trim() ? 0 : w.typedPays[i])} onChange={(e) => change({ amount: e.target.value })}
                    onKeyDown={(e) => { const m = methodKey(e); if (m) (e.preventDefault(), change({ method: m })); }} />
                </Field>
                {i > 0 && <button type="button" className="btn min-h-[52px]" onClick={() => onChange(pay.filter((_, j) => j !== i))}>Remove</button>}
              </div>
              {(p.method === "cheque" || p.method === "bank") && <Field label={p.method === "cheque" ? "Cheque number" : "Bank note"}><input className="field" value={p.note} maxLength={200} onChange={(e) => change({ note: e.target.value })} /></Field>}
            </div>
          );
        })}
        {!sup && pay.length > 0 && pay.length < 4 && w.credit > 0 && <button type="button" className="link" onClick={() => onChange([...pay, { method: METHODS.find((m) => !pay.some((p) => p.method === m)) ?? "cash", amount: "", note: "" }])}>Add another way</button>}
        {w.payProblem && (!sup || sup.text || sup.amount) && <Problem>{w.payProblem}</Problem>}
        {!d.walkIn && w.credit > 0 && <p className="note">{inr(w.credit)} goes on credit{customer && `. ${customer.name} will owe ${inr(customer.balance + w.credit)}`}</p>}
        {w.change > 0 && <GiveBack amount={w.change} />}
        <button className="btn btn-main w-full">Done</button>
      </form>
    </Dialog>
  );
}

/** Money for their old dues, taken without leaving the bill. */
export function TakePayment({ customer, amount, today, onSaved, onClose }: { customer: Customer; amount: number; today: string; onSaved: (amount: number) => void; onClose: () => void }) {
  const [text, setText] = useState(toInput(amount)), [method, setMethod] = useState<Method>("cash"), [note, setNote] = useState(""), [requestId] = useState(newId);
  const { busy, error, run } = useCall();
  const paise = parseRupees(text);
  return (
    <Dialog title="Take a payment" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), e.stopPropagation(), run(async () => {
        await call("savePayments", { requestId, direction: "in", lines: [{ customerId: customer.id, amount: paise!, method, paidOn: today, note }] });
        onSaved(paise!);
      }))}>
        <p className="text-muted">{customer.name}. {owesText(customer.balance)}. The bill stays open behind this box.</p>
        <Field label="Amount received"><Rupees value={text} bad={paise === null} onChange={(e) => setText(e.target.value)} autoFocus /></Field>
        <Methods value={method} onPick={setMethod} />
        {method !== "cash" && <Field label={method === "cheque" ? "Cheque number" : "Note"}><input className="field" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /></Field>}
        <Problem error={error} />
        <button className="btn btn-main w-full" disabled={busy || !paise}>{busy ? "Saving" : `Save payment, ${inr(paise ?? 0)}`}</button>
      </form>
    </Dialog>
  );
}

export function LeaveBox({ text, busy, error, onStay, onHold, onLeave }: { text: string; busy: boolean; error: ReturnType<typeof useCall>["error"]; onStay: () => void; onHold: () => void; onLeave: () => void }) {
  return (
    <Dialog title="Leave this bill?" onClose={onStay}>
      <p className="mb-5 text-[17px]">{text}. Leaving clears all of it.</p>
      {error?.code === "offline" ? <Problem>The last save got no answer, so the bill may be saved already. Look for it under Sales before you make it again.</Problem> : <Problem error={error} />}
      <div className="mt-4 grid gap-2.5">
        <button type="button" className="btn btn-main" autoFocus onClick={onStay}>Stay on the bill</button>
        <button type="button" className="btn btn-big" disabled={busy} onClick={onHold}><Icon name="pause" size={19} />Hold it for later, then leave</button>
        <button type="button" className="btn btn-big btn-bad" disabled={busy} onClick={onLeave}>Leave and clear</button>
      </div>
    </Dialog>
  );
}

export function DoneView({ done, shop, onNew }: { done: Done; shop: Shop; onNew: () => void }) {
  if (done.kind === "asked")
    return (
      <Finish icon="clock" title="Sent to the owner">
        <p className="text-[17px]">The bill is held. Send the owner a message too, so they see it now. When they answer, a number shows on the Sales button. Open the bill under Held bills to save it.</p>
        <a className="btn btn-big w-full" target="_blank" rel="noopener" href={`https://wa.me/${/^\d{10}$/.test(shop.approvalPhone) ? `91${shop.approvalPhone}` : ""}?text=${encodeURIComponent(`${shop.name}: ${done.headline}. Allow or deny: ${location.origin}/ok/${done.id}`)}`}><Icon name="send" size={19} />Send on WhatsApp</a>
        <button type="button" className="btn btn-main min-h-[60px] w-full" onClick={onNew} autoFocus>New bill</button>
      </Finish>
    );
  const { bill } = done, url = `/api/files/bill/${bill.id}`;
  return (
    <Finish title={`Bill ${bill.number} is saved`} amount={inr(bill.total)} sub={bill.credit ? `${bill.paid ? `${inr(bill.paid)} paid, ` : ""}${inr(bill.credit)} on credit` : "Fully paid"}>
      {bill.change > 0 && <GiveBack amount={bill.change} />}
      {done.to && <Note kind="good">{inr(done.to.amount)} was paid to {done.to.name}. The shop owes them that much less.</Note>}
      {bill.total !== done.expected && <Problem>This bill had already been saved for {inr(bill.total)} before your last change. Open it to check. You can cancel it and make a new one.</Problem>}
      <Print url={url} className="btn btn-big w-full">Print with rate</Print>
      <Print url={`${url}?rate=no`} className="btn btn-big w-full">Print without rate</Print>
      <div className="flex gap-2.5">
        <button type="button" className="btn btn-main min-h-[60px] flex-[2]" onClick={onNew} autoFocus>New bill</button>
        <Link className="btn btn-big min-h-[60px] flex-1" href="/sales">Close</Link>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-x-6">
        <Link className="link" href={`/bills/${bill.id}`}>Open this bill</Link>
        <Send url={url} className="link" name={`Bill ${bill.number}`} phone={done.phone} text={`${shop.name}: bill ${bill.number}, ${inr(bill.total)}${bill.credit ? `. To pay: ${inr(bill.credit)}` : ""}`}>Send the bill</Send>
      </div>
    </Finish>
  );
}
