"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { METHOD_NAME, METHODS, count, type Method } from "@/lib/labels";
import { inr, parseRupees } from "@/lib/money";
import { Note, Problem } from "@/ui/bits";
import { call, newId, useCall } from "@/ui/call";
import { Dialog } from "@/ui/dialog";
import { methodKey, Rupees } from "@/ui/fields";
import { Icon } from "@/ui/icons";
import { CustomerForm, owesText, PersonPicker, SupplierForm, type Person } from "@/ui/people";
import { useStored } from "@/ui/stored";

type Line = { key: string; who: { kind: Person["kind"]; id: string } | null; text: string; amount: string; method: Method; date: string; note: string; bill: { id: string; number: string } | null };
type State = { requestId: string; lines: Line[] };

/** One payment or fifty. Everything is typed first and saved together. */
export function PaymentsForm({ storeKey, direction, today, owner, shopState, defaultLimit, people, saved, start }: {
  storeKey: string; direction: "in" | "out"; today: string; owner: boolean; shopState: string; defaultLimit: number; people: Person[];
  saved: { who: string; amount: number; day: string }[]; start: { person: string | null; bill: { id: string; number: string } | null };
}) {
  const router = useRouter(), isIn = direction === "in";
  const blank = (like?: Line): Line => ({ key: newId(), who: null, text: "", amount: "", method: like?.method ?? "cash", date: like?.date ?? today, note: "", bill: null });
  const [s, setS] = useStored<State>(storeKey, () => ({ requestId: newId(), lines: [blank()] }));
  const [added, setAdded] = useState<Person[]>([]);
  const [adding, setAdding] = useState<{ key: string; typed: string; kind: "customer" | "supplier" | null } | null>(null);
  const [done, setDone] = useState<{ n: number; total: number; id: string } | null>(null), [tried, setTried] = useState(false);
  const { busy, error, setError, run } = useCall();
  const box = useRef<HTMLDivElement>(null);

  const all = [...added.filter((a) => !people.some((p) => p.id === a.id)), ...people];
  const personOf = (l: Line) => all.find((p) => l.who?.id === p.id && l.who.kind === p.kind) ?? null;
  const used = (l: Line) => !!(l.who || l.text.trim() || l.amount.trim() || l.note.trim());
  const filled = s.lines.filter(used);

  const change = (key: string, more: Partial<Line>) => {
    setError(null);
    setDone(null);
    setS((x) => {
      const lines = x.lines.map((l) => (l.key === key ? { ...l, ...more } : l)), last = lines[lines.length - 1];
      // A fresh empty line is always waiting, with the same date and method as the one above
      if (used(last)) lines.push(blank(last));
      else if (lines.length > 1 && lines[lines.length - 2].key === key) lines[lines.length - 1] = { ...last, method: lines[lines.length - 2].method, date: lines[lines.length - 2].date };
      return { ...x, lines };
    });
  };
  const remove = (key: string) => setS((x) => ({ ...x, lines: x.lines.length > 1 ? x.lines.filter((l) => l.key !== key) : [blank()] }));
  const focus = (key: string | undefined, part: string) => key && box.current?.querySelector<HTMLInputElement>(`[data-line="${key}"] [data-part="${part}"] input`)?.focus();
  const after = (key: string) => s.lines[s.lines.findIndex((l) => l.key === key) + 1]?.key;

  // Opened for one person: put them on an empty line. Used once, then taken off the address
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !start.person) return;
    started.current = true;
    history.replaceState(null, "", isIn ? "/payments" : "/payments?out=1");
    const p = people.find((x) => x.id === start.person), key = s.lines.find((l) => !used(l))?.key ?? s.lines.find((l) => l.who?.id === start.person)?.key;
    if (p && key) queueMicrotask(() => (change(key, { who: { kind: p.kind, id: p.id }, text: p.name, bill: start.bill }), focus(key, "amount")));
  });

  const problem = (l: Line) => (!l.who ? "Choose the name from the list" : parseRupees(l.amount) === null || !parseRupees(l.amount) ? "Enter the amount" : !l.date ? "Enter the date" : l.date > today ? "The date is in the future" : "");
  const serverLine = (l: Line) => error?.lines?.[filled.indexOf(l)];
  const twin = (l: Line) => {
    const a = parseRupees(l.amount);
    if (!l.who || !a) return "";
    if (filled.some((o) => o !== l && o.who?.id === l.who!.id && parseRupees(o.amount) === a)) return "Same person and amount as another line";
    return saved.some((o) => o.who === l.who!.id && o.amount === a) ? "Already saved once with this amount. Is it another payment?" : "";
  };
  const totals = METHODS.map((m) => [m, filled.filter((l) => l.method === m).reduce((a, l) => a + (parseRupees(l.amount) ?? 0), 0)] as const).filter(([, n]) => n);
  const total = totals.reduce((a, [, n]) => a + n, 0);

  const save = () => run(async () => {
    setTried(true);
    if (!filled.length || filled.some(problem)) return;
    const r = await call("savePayments", {
      requestId: s.requestId, direction,
      lines: filled.map((l) => ({ customerId: l.who!.kind === "customer" ? l.who!.id : null, supplierId: l.who!.kind === "supplier" ? l.who!.id : null, amount: parseRupees(l.amount)!, method: l.method, paidOn: l.date, note: l.note, billId: l.bill?.id ?? null })),
    });
    setDone({ n: r.payments.length, total, id: r.payments[0].id });
    setS({ requestId: newId(), lines: [blank()] });
    setTried(false);
    router.refresh();
  });
  const newPerson = (p: Person) => {
    setAdded([p, ...added]);
    change(adding!.key, { who: { kind: p.kind, id: p.id }, text: p.name });
    const { key } = adding!;
    flushSync(() => setAdding(null)); // the box closes and gives the focus back to the name. Only then move it on
    focus(key, "amount");
    router.refresh();
  };

  const cols = "lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,0.85fr)_minmax(0,1.05fr)_minmax(0,1.15fr)_36px]";
  return (
    <div ref={box} className="space-y-4" onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && (e.preventDefault(), save())}>
      {done && (
        <Note kind="good" role="status" className="items-center">
          <span className="flex flex-wrap items-center justify-between gap-x-4"><span>{count(done.n, "payment")} saved, {inr(done.total)}.</span>
          {done.n === 1 && <a className="link -my-2" href={`/api/files/receipt/${done.id}`} target="_blank">Receipt</a>}</span>
        </Note>
      )}
      <div>
        <div aria-hidden className={`hidden gap-2.5 border-b border-line pb-2 text-[14px] font-semibold text-muted lg:grid ${cols}`}><span>{isIn ? "From" : "To"}</span><span>Amount</span><span>Method</span><span>Date</span><span>Note</span><span /></div>
        <div className="max-lg:space-y-2.5">
          {s.lines.map((l, i) => {
            const p = personOf(l), bad = (used(l) && tried && problem(l)) || serverLine(l) || "", amount = parseRupees(l.amount) ?? 0, warn = twin(l);
            const next = p?.balance !== undefined ? p.balance + (isIn ? -amount : amount) : null;
            return (
              <div key={l.key} data-line={l.key} role="group" aria-label={`Payment ${i + 1}`} className={`grid grid-cols-2 gap-2 max-lg:rounded-[18px] max-lg:bg-soft max-lg:p-3 max-lg:[--fill:white] lg:items-start lg:gap-2.5 lg:border-b lg:border-line lg:py-2.5 ${cols}`}>
                <div data-part="who" className="max-lg:col-span-2">
                  <PersonPicker label={isIn ? "From" : "To"} people={all} text={l.text} invalid={!!bad && !l.who} placeholder={isIn ? "Name or phone" : "Supplier or customer"}
                    onText={(text) => change(l.key, { text, who: null, bill: null })} onPick={(x) => (change(l.key, { who: { kind: x.kind, id: x.id }, text: x.name, bill: null }), focus(l.key, "amount"))}
                    onNew={(typed) => setAdding({ key: l.key, typed, kind: isIn ? "customer" : null })} newWord={isIn ? "customer" : "name"} onKey={(e) => e.key === "Enter" && !e.ctrlKey && (e.preventDefault(), focus(l.key, "amount"))} />
                  {p && p.balance !== undefined && <p className="hint mx-0.5 mt-1.5">{amount ? `${owesText(p.balance)}, then ${next! < 0 ? `shop owes ${inr(-next!)}` : inr(next!)}` : owesText(p.balance)}</p>}
                  {l.bill && <p className="hint mx-0.5 mt-1">For bill {l.bill.number}. <button type="button" className="font-semibold text-ink underline underline-offset-2" onClick={() => change(l.key, { bill: null })}>Clear oldest dues instead</button></p>}
                </div>
                <div data-part="amount"><Rupees aria-label="Amount" className="font-semibold" placeholder="0" value={l.amount} bad={!!bad && !amount} onChange={(e) => change(l.key, { amount: e.target.value })}
                  onKeyDown={(e) => { const m = methodKey(e); if (m) (e.preventDefault(), change(l.key, { method: m })); else if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) (e.preventDefault(), focus(l.key, "note")); }} /></div>
                <select aria-label="Method" className="field font-semibold" value={l.method} onChange={(e) => change(l.key, { method: e.target.value as Method })}>{METHODS.map((m) => <option key={m} value={m}>{METHOD_NAME[m]}</option>)}</select>
                <input aria-label="Date" type="date" className="field px-2.5 text-[15.5px]" value={l.date} max={today} onChange={(e) => change(l.key, { date: e.target.value })} />
                <div data-part="note"><input aria-label="Note" className="field" placeholder={l.method === "cheque" ? "Cheque number" : "Note"} maxLength={200} value={l.note} onChange={(e) => change(l.key, { note: e.target.value })}
                  onKeyDown={(e) => e.key === "Enter" && !e.ctrlKey && !e.metaKey && (e.preventDefault(), focus(after(l.key), "who"))} /></div>
                {used(l) ? <button type="button" onClick={() => remove(l.key)} aria-label={`Remove payment ${i + 1}`} className="flex min-h-11 items-center justify-start rounded-xl text-muted max-lg:col-span-2 max-lg:-my-1.5 lg:min-h-[52px] lg:justify-center lg:hover:bg-soft"><span className="text-[14.5px] font-semibold underline underline-offset-4 lg:hidden">Remove this line</span><Icon name="x" size={19} className="max-lg:hidden" /></button> : <span className="max-lg:hidden" />}
                {(bad || warn) && <p className="bad col-span-full mx-0.5">{bad || warn}</p>}
              </div>
            );
          })}
        </div>
      </div>
      <Problem error={error} />
      {tried && !error && filled.some(problem) && <Problem>Nothing is saved yet. Fix the lines marked in orange</Problem>}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <button type="button" className={`btn min-h-[58px] max-md:w-full ${isIn ? "btn-main" : "btn-out"}`} disabled={busy || !filled.length} onClick={save}>{busy ? "Saving" : filled.length > 1 ? `Save ${filled.length} payments, ${inr(total)}` : `Save payment${total ? `, ${inr(total)}` : ""}`}</button>
        {filled.length > 1 && <p className="font-semibold tabular-nums">{totals.map(([m, n]) => `${METHOD_NAME[m]} ${inr(n)}`).join(", ")}</p>}
        <p className="hint basis-full text-[15px] max-md:hidden">In the amount box, press C for cash, U for UPI, B for bank, Q for cheque. Enter goes to the next box.</p>
      </div>
      {adding && (
        <Dialog title={adding.kind === "customer" ? "New customer" : adding.kind === "supplier" ? "New supplier" : `Who is ${adding.typed}?`} onClose={() => setAdding(null)}>
          {adding.kind === null ? <div className="grid gap-2.5"><button type="button" className="btn btn-big" onClick={() => setAdding({ ...adding, kind: "supplier" })}>A supplier or someone else we pay</button><button type="button" className="btn btn-big" onClick={() => setAdding({ ...adding, kind: "customer" })}>A customer getting money back</button></div>
            : adding.kind === "supplier" ? <SupplierForm start={{ name: adding.typed }} onSaved={(x) => newPerson({ ...x, kind: "supplier" })} />
            : <CustomerForm start={{ typed: adding.typed }} owner={owner} shopState={shopState} defaultLimit={defaultLimit} onSaved={(x) => newPerson({ kind: "customer", id: x.id, name: x.name, phone: x.phone, balance: 0 })} />}
        </Dialog>
      )}
    </div>
  );
}
