"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { showClock } from "@/lib/dates";
import { inr, parseRupees, toInput } from "@/lib/money";
import type { EntryFacts, EntryKind, OwnExpense, Tab } from "@/server/summary";
import { Field, Note, Problem, Words } from "./bits";
import { call, newId, useCall } from "./call";
import { Dialog } from "./dialog";
import { Rupees } from "./fields";
import { Icon, type IconName } from "./icons";

const KINDS: [EntryKind, string, IconName][] = [["expense", "Expense", "file"], ["salary", "Salary", "user"], ["advance", "Advance", "clock"], ["family", "Family", "customers"], ["home", "Home", "shop"], ["bank", "Bank", "payments"]];
const TYPES = ["Tea", "Freight", "Printing paper", "Tools", "Petrol"], OTHER = "Other", FROM = [["cash", "Cash"], ["upi", "UPI"], ["bank", "Bank"]] as const;
/** Someone who is not among the names yet */
const NEW = "new";

type Props = {
  onClose: () => void; /** The tab the money is on, and what to say */ onSaved: (tab: Tab, said: string) => void;
  /** Null: today */ day?: string | null;
  /** The owner's box, with salaries, family, home and bank. Without it, expenses only */
  facts?: EntryFacts;
  /** What should be in the drawer. Left out when it is not known */
  drawer?: number | null;
  /** What this person wrote today */
  own?: OwnExpense[];
};

/** Money that is not a bill or a party's payment: one kind, one amount, one button. */
export function EntryBox({ onClose, onSaved, day = null, facts, drawer = null, own = [] }: Props) {
  const router = useRouter(), [requestId] = useState(newId), { busy, error, setError, run } = useCall();
  const [kind, setKind] = useState<EntryKind>("expense"), [v, setV] = useState({ what: "", other: "", who: "", newName: "", amount: "", way: "out" as "in" | "out", from: "cash" as (typeof FROM)[number][0], note: "", tried: false });
  const set = (more: Partial<typeof v>) => (setV({ ...v, ...more }), setError(null));
  const pick = (k: EntryKind) => (setKind(k), set({ what: "", other: "", who: "", newName: "", way: "out", tried: false, ...((k === "salary" || kind === "salary") && { amount: "" }) }));

  const pays = kind === "salary" || kind === "advance", man = facts?.staff.find((s) => s.id === v.who), isNew = pays && (v.who === NEW || !facts?.staff.length);
  const typed = parseRupees(v.amount) ?? 0, cut = kind === "salary" && man ? Math.min(man.advance, typed) : 0, money = typed - cut, left = (man?.advance ?? 0) - cut;
  const isIn = v.way === "in", fromCash = kind === "home" || kind === "bank" || v.from === "cash", home = facts?.home ?? 0;
  const what = kind === "expense" ? (v.what === OTHER ? v.other.trim() : v.what) : kind === "family" ? (v.what === NEW || !facts?.family.length ? v.newName.trim() : v.what) : "";
  const name = pays ? (isNew ? v.newName.trim() : man?.name ?? "") : what;
  const need = kind === "expense" && !what ? "Choose what it was for" : (pays || kind === "family") && !name ? (kind === "family" ? "Choose who took it" : "Choose who") : !typed ? "Enter the amount" : kind === "home" && isIn && typed > home ? `Only ${inr(home)} is at home` : "";
  const title = { expense: what, salary: `Salary, ${name}`, advance: `Advance, ${name}`, family: `Family, ${name}`, home: isIn ? "Brought back from home" : "Taken home", bank: isIn ? "Cash taken from the bank" : "Cash put in the bank" }[kind];

  const save = () => run(async () => {
    if (need) return setV({ ...v, tried: true });
    await call("saveEntry", { requestId, kind, what, staffId: pays && !isNew ? v.who : null, newStaff: isNew ? name : "", direction: v.way, amount: typed, cut, method: fromCash ? "cash" : v.from, day, note: v.note });
    onSaved(fromCash ? "cash" : (v.from as Tab), `${title}, ${inr(money)} saved`);
    router.refresh();
  });
  const undo = (id: string) => run(async () => (await call("cancelEntry", { id }), router.refresh()));

  const chips = (label: string, list: [string, string][], at: "what" | "who") => (
    <div role="group" aria-label={label}><span className="label">{label}</span>
      <div className="flex flex-wrap gap-2">{list.map(([k, text]) => <button key={k} type="button" className="chip" aria-pressed={v[at] === k} onClick={() => set({ [at]: k })}>{text}</button>)}</div>
    </div>
  );
  const way = (out: string, back: string) => (
    <div role="group" aria-label="Which way" className="seg">{([["out", out], ["in", back]] as const).map(([k, text]) => <button key={k} type="button" aria-pressed={v.way === k} onClick={() => set({ way: k })}>{text}</button>)}</div>
  );
  return (
    <Dialog title={facts ? "Add entry" : "Add expense"} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), save())}>
        {facts && (
          <div role="group" aria-label="What kind" className="grid grid-cols-3 gap-2">
            {KINDS.map(([k, text, icon]) => <button key={k} type="button" className="opt min-h-[66px] items-center gap-1 px-1" aria-pressed={kind === k} onClick={() => pick(k)}><Icon name={icon} size={22} weight={1.9} />{text}</button>)}
          </div>
        )}
        {kind === "expense" && chips("What was it for?", [...TYPES, OTHER].map((t) => [t, t]), "what")}
        {kind === "expense" && v.what === OTHER && <Field label="What was it?"><input className="field" autoFocus maxLength={60} value={v.other} placeholder="Like courier or cleaning" onChange={(e) => set({ other: e.target.value })} /></Field>}
        {pays && !!facts?.staff.length && (
          <div role="group" aria-label="Who?"><span className="label">Who?</span>
            <div className="grid grid-cols-2 gap-2">
              {facts.staff.map((s) => <button key={s.id} type="button" className="opt" aria-pressed={v.who === s.id} onClick={() => set({ who: s.id, ...(kind === "salary" && { amount: s.salary ? toInput(s.salary) : "" }) })}><span className="break-words">{s.name}</span><small>{s.advance ? `Advance open ${inr(s.advance)}` : "No advance open"}</small></button>)}
              <button type="button" className="opt" aria-pressed={v.who === NEW} onClick={() => set({ who: NEW, ...(kind === "salary" && { amount: "" }) })}><span>Someone else</span><small>Adds a name to this list</small></button>
            </div>
          </div>
        )}
        {kind === "family" && !!facts?.family.length && chips("Who took it?", [...facts.family.map((n) => [n, n] as [string, string]), [NEW, "Someone else"]], "what")}
        {(isNew || (kind === "family" && (v.what === NEW || !facts?.family.length))) && <Field label="Name"><input className="field" maxLength={60} value={v.newName} onChange={(e) => set({ newName: e.target.value })} /></Field>}
        {kind === "home" && way("Taken home", "Brought back")}
        {kind === "bank" && way("Put in the bank", "Taken from the bank")}
        <Field label={kind === "salary" ? "Salary this month" : "Amount"}><Rupees className="text-xl font-bold" value={v.amount} placeholder="0" bad={v.tried && !typed} onChange={(e) => set({ amount: e.target.value })} /></Field>
        {kind === "salary" && man && (
          <dl className="tray totals">
            <dt>Advance cut</dt><dd>{inr(-cut)}</dd>
            <dt className="sum">Pay now</dt><dd className="sum">{inr(money)}</dd>
          </dl>
        )}
        {kind === "salary" && left > 0 && typed > 0 && <Note>The advance is more than the salary. {inr(left)} stays open for next month.</Note>}
        {kind === "advance" && man && typed > 0 && <p className="hint">{man.name} will have {inr(man.advance + typed)} open. All of it is cut from the next salary.</p>}
        {kind === "home" && <p className="hint">Cash at home is {inr(home)}{typed > 0 && (!isIn || typed <= home) && `, then ${inr(home + (isIn ? -typed : typed))}`}</p>}
        {kind !== "home" && kind !== "bank" && (
          <div role="group" aria-label="Paid from"><span className="label">Paid from</span>
            <div className="seg">{FROM.map(([k, text]) => <button key={k} type="button" aria-pressed={v.from === k} onClick={() => set({ from: k })}>{text}</button>)}</div>
          </div>
        )}
        <Field label="Note"><input className="field" maxLength={200} value={v.note} placeholder="If you want to add one" onChange={(e) => set({ note: e.target.value })} /></Field>
        {drawer !== null && fromCash && money > 0 && (isIn || money <= drawer ? <p className="hint">Drawer after this: {inr(drawer + (isIn ? money : -money))}</p> : <Note>More than the {inr(Math.max(0, drawer))} that should be in the drawer. Check the amount.</Note>)}
        {v.tried && need ? <Problem>{need}</Problem> : <Problem error={error} />}
        <button className={`btn min-h-[58px] w-full ${isIn ? "btn-main" : "btn-out"}`} disabled={busy}>{busy ? "Saving" : `Save${money > 0 ? `, ${inr(money)}` : ""}`}</button>
      </form>
      {own.length > 0 && (
        <section aria-label="Written by you today" className="mt-5"><h3 className="text-[17px] font-bold">Written by you today</h3>
          <div className="list">{own.map((r) => (
            <div key={r.id} className={`row py-1.5 ${r.off ? "text-muted" : ""}`}><Words name={r.what} sub={[r.note, r.method !== "cash" && FROM.find(([k]) => k === r.method)?.[1], r.off ? "Cancelled" : showClock(r.at)].filter(Boolean).join(", ")} />
              {!r.off && <button type="button" className="link" disabled={busy} onClick={() => undo(r.id)}>Cancel</button>}<span className={`num amount min-w-[60px] ${r.off ? "line-through" : ""}`}>{inr(r.amount)}</span></div>
          ))}</div>
        </section>
      )}
    </Dialog>
  );
}
