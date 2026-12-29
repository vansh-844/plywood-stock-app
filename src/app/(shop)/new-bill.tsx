"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { whyBlocked } from "@/lib/block";
import { emptyDraft, isEmpty, newLine, toBill, workOut, type Draft, type DraftLine, type DraftPay } from "@/lib/draft";
import { STATES } from "@/lib/gst";
import { count, METHOD_NAME, METHODS, rateUnit, type Method } from "@/lib/labels";
import { inr, rupees } from "@/lib/money";
import type { SavedBill } from "@/server/actions/bills";
import type { Buyer, Held, Item, Shop, Size } from "@/server/queries";
import { Field, Head, Problem } from "@/ui/bits";
import { call, newId, useCall, wide } from "@/ui/call";
import { Dialog } from "@/ui/dialog";
import { Discount, methodKey, Num, Rupees } from "@/ui/fields";
import { Print, Send } from "@/ui/files";
import { ItemPicker } from "@/ui/items";
import { CustomerForm, owesText, PersonPicker, PinBox, type Person } from "@/ui/people";
import { useStored } from "@/ui/stored";
import { LineEditor } from "./line-editor";

type Props = {
  items: Item[]; customers: Buyer[]; shop: Shop; held: Held[]; owner: boolean; user: { id: string; name: string }; businessId: string;
  copy: { id: string; number: string; customerId: string | null; lines: DraftLine[]; gone: string[] } | null; start: { customer: string | null; item: string | null; held: string | null };
};
type Done = { kind: "saved"; bill: SavedBill; expected: number; phone: string } | { kind: "asked" };

export function NewBill({ items, customers, shop, held, owner, user, businessId, copy, start }: Props) {
  const router = useRouter();
  const [d, setD] = useStored<Draft>(`bill:${businessId}:${user.id}`, () => emptyDraft(newId()));
  const [added, setAdded] = useState<Buyer[]>([]);
  const [search, setSearch] = useState(""), [who, setWho] = useState("");
  const [step, setStep] = useState<"items" | "pay">("items");
  const [edit, setEdit] = useState<{ item: Item; line: DraftLine; isNew: boolean } | null>(null);
  const [newCustomer, setNewCustomer] = useState<string | null>(null);
  const [showBuyer, setShowBuyer] = useState(!!d.buyer.name);
  const [ask, setAsk] = useState<string[] | null>(null), [pin, setPin] = useState("");
  const [done, setDone] = useState<Done | null>(null);
  const [tried, setTried] = useState(false), [say, setSay] = useState("");
  const { busy, error, setError, run } = useCall();
  const searchBox = useRef<HTMLInputElement>(null), whoBox = useRef<HTMLInputElement>(null);

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const people = useMemo(() => [...added.filter((a) => !customers.some((c) => c.id === a.id)), ...customers], [added, customers]);
  const customer = people.find((c) => c.id === d.customerId) ?? null;
  const home = customer?.gstin?.slice(0, 2) ?? customer?.stateCode ?? shop.stateCode;
  const place = home !== shop.stateCode && !d.atShop ? home : shop.stateCode;
  const w = workOut(d, byId, place !== shop.stateCode);
  const total = w.bill?.total ?? 0;
  // Blocked already, or only once it is known how much of this bill goes on credit
  const blocked = customer ? whyBlocked(customer, 0, shop.maxDueDays) : [];
  const overLimit = customer && !blocked.length && w.chosen ? whyBlocked(customer, w.credit, shop.maxDueDays) : [];
  const stop = blocked.length + overLimit.length > 0;

  const set = (more: Partial<Draft>) => (setD((x) => ({ ...x, ...more })), setError(null));
  const setLine = (key: string, more: Partial<DraftLine>) => (setD((x) => ({ ...x, lines: x.lines.map((l) => (l.key === key ? { ...l, ...more } : l)) })), setError(null));
  const removeLine = (key: string) => (setD((x) => ({ ...x, lines: x.lines.filter((l) => l.key !== key) })), setError(null));

  function pickItem(item: Item, size: Size) {
    setSearch("");
    const line = newLine(newId(), item, item.unit === "sqft" && !size.length ? null : size);
    if (!wide()) return setEdit({ item, line, isNew: true });
    const same = d.lines.find((l) => l.stockItemId === size.id && !l.cut);
    // Drawn at once, so a fast typist's next key lands in the count box
    if (!same) flushSync(() => set({ lines: [...d.lines, line] }));
    document.getElementById(`qty-${(same ?? line).key}`)?.focus();
  }
  const pickCustomer = (c: Person | Buyer) => (setWho(""), setShowBuyer(false), set({ customerId: c.id, atShop: false, buyer: { name: "", phone: "", address: "" } }));

  const holdInput = (x: Draft, worked = w) => ({ label: people.find((c) => c.id === x.customerId)?.name ?? x.buyer.name, total: worked.bill?.total ?? 0, draft: { ...x, approvalId: null }, heldId: x.heldId });
  function reset() {
    setD(emptyDraft(newId()));
    setStep("items");
    setTried(false);
    setShowBuyer(false);
    setAsk(null);
    setPin("");
    setWho("");
    window.scrollTo(0, 0);
  }
  const hold = () => run(async () => {
    await call("holdBill", holdInput(d));
    reset();
    setSay("Bill held. Find it under Held bills.");
    router.refresh();
  });
  const openHeld = (h: Held) => run(async () => {
    if (!isEmpty(d) && d.heldId !== h.id) await call("holdBill", holdInput(d));
    setD({ ...emptyDraft(newId()), ...(h.draft as Partial<Draft>), heldId: h.id, approvalId: h.approval === "allowed" ? h.approvalId : null });
    setStep("items");
    setSay("");
    router.refresh();
  });
  const dropHeld = (h: Held) => run(async () => {
    await call("dropHeld", { id: h.id });
    if (d.heldId === h.id) set({ heldId: null, approvalId: null });
    router.refresh();
  });

  // Links from other pages: /?customer=, ?item=, ?copy=, ?held=. Used once, then taken off the address
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const item = start.item && items.find((i) => i.sizes.some((s) => s.id === start.item)), h = held.find((x) => x.id === start.held);
    if (location.search) history.replaceState(null, "", "/");
    queueMicrotask(() => {
      if (h) openHeld(h);
      else if (copy)
        run(async () => {
          if (!isEmpty(d)) await call("holdBill", holdInput(d));
          setD({ ...emptyDraft(newId()), customerId: copy.customerId, lines: copy.lines, copiedFrom: copy.id });
          setSay(`Copied from bill ${copy.number} at today's prices.` + (copy.gone.length ? ` No longer sold: ${copy.gone.join(", ")}.` : ""));
          router.refresh();
        });
      else {
        if (start.customer) set({ customerId: start.customer });
        if (item) pickItem(item, item.sizes.find((s) => s.id === start.item)!);
      }
    });
  });

  const save = (more: { ownerOk?: boolean; ownerPin?: string } = {}) => run(async () => {
    setTried(true);
    setSay("");
    if (!w.ready || w.payProblem || !w.chosen || stop) return;
    try {
      const r = await call("saveBill", { ...toBill(d, w, place), ...more });
      if ("needsOk" in r && r.needsOk) return setAsk(r.needsOk);
      setDone({ kind: "saved", bill: r.saved!, expected: total, phone: customer?.phone || d.buyer.phone });
      reset();
      router.refresh();
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "customer") whoBox.current?.focus();
      if (code === "address") setShowBuyer(true);
      if (code !== "wrong" && code !== "locked" && code !== "offline") setAsk(null);
      throw e;
    }
  });
  const askOwner = () => run(async () => {
    await call("askOwner", { bill: toBill(d, w, place), held: holdInput(d) });
    setDone({ kind: "asked" });
    reset();
    router.refresh();
  });

  if (done) return <DoneView done={done} shop={shop.name} onNew={() => (setDone(null), wide() && requestAnimationFrame(() => searchBox.current?.focus()))} />;

  const lineError = (i: number) => error?.lines?.[i] ?? (tried ? w.lines[i].problem : "");
  const payNow = (pay: DraftPay[], onCredit = false) => set({ pay, onCredit });
  const n = d.lines.length;
  return (
    <div className="flex flex-1 flex-col gap-5 md:grid md:grid-cols-[minmax(0,1fr)_370px] md:items-start"
      onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && (e.preventDefault(), save())}>
      <section className={`flex flex-1 flex-col gap-4 ${step === "pay" ? "max-md:hidden" : ""}`} aria-label="Items">
        <Head title={d.heldId ? "Held bill" : "New bill"}><Link className="link" href="/bills">All bills</Link></Head>
        {say && <p role="status" className="good">{say}</p>}
        {step === "items" && error && <div className="md:hidden"><Problem error={error} /></div>}
        <ItemPicker items={items} text={search} onText={setSearch} onPick={pickItem} inputRef={searchBox} autoFocus={wide()} />

        {n === 0 ? (
          <p className="hint">{items.length ? "Type part of a name, a size or a brand. Shop words like sunmica work too." : <>There are no items yet. {owner ? <Link className="link" href="/stock/new">Add the first item</Link> : "Ask the owner to add them."}</>}</p>
        ) : (
          <div className="list max-md:-mx-1">
            <div className="hidden grid-cols-[minmax(0,1fr)_84px_116px_136px_110px_44px] gap-2 bg-page px-4 py-2 text-[15px] font-semibold text-muted md:grid">
              <span>Item</span><span>Count</span><span>Price</span><span>Discount</span><span className="text-right">Amount</span><span />
            </div>
            {w.lines.map((l, i) => {
              const item = l.item, bad = lineError(i), key = l.line.key;
              const open = () => item && setEdit({ item: item as Item, line: l.line, isNew: false });
              const note = <>
                {bad && <span className="block text-[15px] font-medium text-orange">{bad}</span>}
                {l.short && <span className="block text-[15px] font-medium text-orange">{l.short}</span>}
              </>;
              const facts = [l.sizeText, l.detail].filter(Boolean).join(", ");
              const cutNote = l.line.cut && !l.problem ? (l.size ? `Cut from ${count(l.stockQty, item!.word)}` : "Made to order") : "";
              return (
                <div key={key} className={bad ? "bg-warn" : ""}>
                  <button type="button" onClick={open} className="row md:hidden" aria-label={`Change ${item?.name ?? "item"}`}>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{item?.name ?? "Item"}</span>
                      <span className="hint block">{item ? count(l.qty, item.word) : ""}{facts && `, ${facts}`}</span>
                      {(cutNote || l.discount > 0) && <span className="hint block">{[cutNote, l.discount > 0 && `${inr(l.discount)} off`].filter(Boolean).join(", ")}</span>}
                      {note}
                    </span>
                    <span className="num font-semibold">{inr(l.net)}</span>
                  </button>
                  <div className="hidden grid-cols-[minmax(0,1fr)_84px_116px_136px_110px_44px] items-center gap-2 px-4 py-2 md:grid">
                    <span className="min-w-0">
                      <span className="block font-medium">{item?.name ?? "Item"}</span>
                      {item?.unit === "sqft" ? <button type="button" onClick={open} className="block text-left text-[15px] text-blue underline underline-offset-2">{facts || "Choose the size"}{cutNote && `. ${cutNote}`}</button>
                        : <span className="hint block">{item && `per ${rateUnit(item.unit, item.word)}`}</span>}
                      {note}
                    </span>
                    <Num id={`qty-${key}`} aria-label={`Count of ${item?.name}`} bad={!!bad && !l.qty} value={l.line.qty} onChange={(e) => setLine(key, { qty: e.target.value })}
                      onKeyDown={(e) => e.key === "Enter" && !e.ctrlKey && !e.metaKey && (e.preventDefault(), searchBox.current?.focus())} />
                    <Rupees aria-label={`Price of ${item?.name}`} value={l.line.rate} onChange={(e) => setLine(key, { rate: e.target.value })} />
                    <Discount label={`Discount on ${item?.name}`} value={l.line.discount} pct={l.line.pct} onChange={(v) => setLine(key, v)} />
                    <span className="num font-semibold">{rupees(l.net)}</span>
                    <button type="button" onClick={() => removeLine(key)} aria-label={`Remove ${item?.name}`} className="grid size-11 place-items-center rounded-lg text-xl text-muted hover:bg-page">×</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {n > 0 && <div className="flex gap-3"><button type="button" className="btn btn-small" onClick={hold} disabled={busy}>Hold this bill</button><button type="button" className="btn btn-small" onClick={() => window.confirm("Clear everything on this bill?") && reset()}>Clear</button></div>}

        {held.filter((h) => h.id !== d.heldId).length > 0 && (
          <section aria-label="Held bills">
            <h2 className="mb-2">Held bills</h2>
            <div className="list">
              {held.filter((h) => h.id !== d.heldId).map((h) => (
                <div key={h.id} className="row flex-wrap">
                  <span className="min-w-40 flex-1">
                    <span className="block font-medium">{h.label}, {inr(h.total)}</span>
                    <span className="hint block">By {h.by}</span>
                  </span>
                  {h.approval === "waiting" && <span className="tag">Waiting for the owner</span>}
                  {h.approval === "allowed" && <span className="tag tag-good">Owner said yes</span>}
                  {h.approval === "refused" && <span className="tag tag-warn">Owner said no</span>}
                  <span className="flex gap-2">
                    <button type="button" className="btn btn-small" onClick={() => openHeld(h)} disabled={busy}>Open</button>
                    <button type="button" className="btn btn-small" onClick={() => window.confirm(`Remove the held bill for ${h.label}?`) && dropHeld(h)} disabled={busy}>Remove</button>
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
        {n > 0 && (
          <div className="bar md:hidden">
            <button type="button" className="btn btn-main justify-between" onClick={() => (setTried(true), w.ready && (setTried(false), setStep("pay"), window.scrollTo(0, 0)))}>
              <span>{count(n, "item")}, {inr(total)}</span><span>Payment →</span>
            </button>
          </div>
        )}
      </section>

      <aside className={`flex flex-1 flex-col gap-4 side ${step === "items" ? "max-md:hidden" : ""}`} aria-label="Customer and payment">
        <div className="md:hidden"><Head title="Payment" sub={`${count(n, "item")} on this bill`}><button type="button" className="link" onClick={() => setStep("items")}>← Items</button></Head></div>

        {customer ? (
          <div className="flex items-start justify-between gap-2 rounded-xl border border-line bg-white p-3">
            <div className="min-w-0">
              <p className="font-semibold">{customer.name}</p>
              <p className="hint">{owesText(customer.balance)}. Limit {inr(customer.creditLimit)}</p>
            </div>
            <button type="button" className="btn btn-small" onClick={() => (set({ customerId: null, atShop: false }), requestAnimationFrame(() => whoBox.current?.focus()))}>Change</button>
          </div>
        ) : (
          <div>
            <PersonPicker label="Customer" showLabel inputRef={whoBox} people={people.map((c) => ({ ...c, kind: "customer" as const }))} text={who} onText={setWho} placeholder="Name or phone. Empty for a walk-in"
              onPick={pickCustomer} onNew={setNewCustomer} invalid={error?.code === "customer"} />
            {!showBuyer && <button type="button" className="link" onClick={() => setShowBuyer(true)}>Write a name on the bill</button>}
          </div>
        )}
        {customer && blocked.length > 0 && (
          <div role="alert" className="warn space-y-2">
            <p className="font-semibold">No new bill for {customer.name}</p>
            {blocked.map((t) => <p key={t}>{t}</p>)}
            <div className="flex flex-wrap gap-3">
              <Link className="btn btn-small" href={`/payments?customer=${customer.id}`}>Take payment</Link>
              <button type="button" className="btn btn-small" onClick={() => router.refresh()}>Check again</button>
            </div>
          </div>
        )}
        {(showBuyer || (customer && !customer.address && error?.code === "address")) && (
          <div className="space-y-3 rounded-xl border border-line bg-white p-3">
            {!customer && <>
              <Field label="Name on the bill"><input className="field" value={d.buyer.name} maxLength={120} onChange={(e) => set({ buyer: { ...d.buyer, name: e.target.value } })} /></Field>
              <Field label="Phone number"><input className="field" type="tel" value={d.buyer.phone} maxLength={16} onChange={(e) => set({ buyer: { ...d.buyer, phone: e.target.value } })} /></Field>
            </>}
            {!customer?.address && <Field label="Address"><input className="field" value={d.buyer.address} maxLength={300} onChange={(e) => set({ buyer: { ...d.buyer, address: e.target.value } })} /></Field>}
          </div>
        )}
        {home !== shop.stateCode && (
          <Field label="Where do the goods go?" hint={place === shop.stateCode ? "CGST and SGST" : "IGST, as it is another state"}>
            <select className="field" value={d.atShop ? "shop" : "home"} onChange={(e) => set({ atShop: e.target.value === "shop" })}>
              <option value="home">To {STATES[home]}</option><option value="shop">They take them here, in {STATES[shop.stateCode]}</option>
            </select>
          </Field>
        )}

        <dl className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 rounded-xl border border-line bg-white p-3 tabular-nums md:border-0 md:p-0">
          <dt>Items</dt><dd className="text-right">{rupees(w.lines.reduce((a, l) => a + l.net, 0), true)}</dd>
          <dt><span id="off">Discount on the bill</span></dt><dd className="w-36"><Discount label="Discount on the bill" bad={!!w.discountProblem} value={d.discount} pct={d.pct} onChange={set} /></dd>
          {w.bill && <>
            {w.bill.billDiscount > 0 && d.pct && <><dt className="text-muted">Less</dt><dd className="text-right">{rupees(w.bill.billDiscount, true)}</dd></>}
            {w.bill.igst > 0 ? <><dt>IGST</dt><dd className="text-right">{rupees(w.bill.igst, true)}</dd></> : <><dt>CGST + SGST</dt><dd className="text-right">{rupees(w.bill.cgst + w.bill.sgst, true)}</dd></>}
            {w.bill.roundOff !== 0 && <><dt className="text-muted">Rounding</dt><dd className="text-right text-muted">{rupees(w.bill.roundOff, true)}</dd></>}
          </>}
          <dt className="text-xl font-semibold">Total</dt><dd className="text-right text-2xl font-semibold" data-testid="total">{inr(total)}</dd>
        </dl>
        {w.discountProblem && <Problem>{w.discountProblem}</Problem>}

        <fieldset className="space-y-3">
          <legend className="label">How do they pay?</legend>
          {d.pay.length === 0 ? null : d.pay.map((p, i) => {
            const change = (more: Partial<DraftPay>) => payNow(d.pay.map((x, j) => (j === i ? { ...x, ...more } : x)));
            const rest = i === d.pay.findIndex((x) => !x.amount.trim());
            return (
              <div key={i} className="space-y-2 rounded-xl border border-line bg-white p-3">
                {i > 0 && <PayChips value={p.method} onPick={(method) => change({ method })} />}
                <div className="flex items-end gap-2">
                  <Field className="flex-1" label={`${METHOD_NAME[p.method]} received`}>
                    <Rupees id={`pay-${i}`} bad={!!w.payProblem} value={p.amount} placeholder={rest ? rupees(w.pays.find((x) => x.method === p.method)?.amount ?? 0) : "0"} onChange={(e) => change({ amount: e.target.value })}
                      onKeyDown={(e) => { const m = methodKey(e); if (m) (e.preventDefault(), change({ method: m })); else if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) (e.preventDefault(), save()); }} />
                  </Field>
                  {i > 0 && <button type="button" className="btn" onClick={() => payNow(d.pay.filter((_, j) => j !== i))}>Remove</button>}
                </div>
                {(p.method === "cheque" || p.method === "bank") && <Field label={p.method === "cheque" ? "Cheque number" : "Bank note"}><input className="field" value={p.note} maxLength={200} onChange={(e) => change({ note: e.target.value })} /></Field>}
              </div>
            );
          })}
          <div className={d.pay.length ? "hidden" : ""}><PayChips value={null} onCredit={d.onCredit} onPick={(method) => (flushSync(() => payNow([{ method, amount: "", note: "" }])), wide() && document.getElementById("pay-0")?.focus())} credit={() => payNow([], !d.onCredit)} /></div>
          {d.pay.length > 0 && <div className="flex flex-wrap gap-x-5">
            <button type="button" className="link" onClick={() => payNow([])}>Change how they pay</button>
            {d.pay.length < 4 && w.credit > 0 && <button type="button" className="link" onClick={() => payNow([...d.pay, { method: METHODS.find((m) => !d.pay.some((p) => p.method === m)) ?? "cash", amount: "", note: "" }])}>Add another way</button>}
          </div>}
          {w.payProblem && <Problem>{w.payProblem}</Problem>}
          {tried && w.ready && !w.chosen && <Problem>Choose how they pay</Problem>}
          {w.chosen && w.credit > 0 && <p className="warn">{inr(w.credit)} goes on credit{overLimit.length ? "" : customer ? `. ${customer.name} will owe ${inr(customer.balance + w.credit)}` : ". Choose a customer"}</p>}
          {w.change > 0 && <p className="good text-lg">Give back {inr(w.change)}</p>}
        </fieldset>

        <details className="group" open={!!d.note || undefined}>
          <summary className="link">Add a note</summary>
          <Field label="Note printed on the bill"><input className="field" value={d.note} maxLength={300} onChange={(e) => set({ note: e.target.value })} /></Field>
        </details>
        {!ask && <Problem error={error} />}
        {tried && !w.ready && <Problem>{n ? "Fix the lines marked in orange" : "Add an item first"}</Problem>}
        <div className={`bar ${overLimit.length ? "flex-col" : ""}`}>
          {overLimit.length > 0 && <Problem>{overLimit.join(" ")}</Problem>}
          <button type="button" className="btn btn-main" onClick={() => save()} disabled={busy || stop}>{busy ? "Saving" : stop ? "Bill blocked" : `Save bill, ${inr(total)}`}</button>
        </div>
        <p className="hint max-md:hidden">Ctrl + Enter saves too</p>
      </aside>

      {edit && <LineEditor key={edit.line.key} item={edit.item} start={edit.line} isNew={edit.isNew} onClose={() => setEdit(null)}
        onRemove={() => (removeLine(edit.line.key), setEdit(null))}
        onSave={(l) => (set({ lines: edit.isNew ? [...d.lines, l] : d.lines.map((x) => (x.key === l.key ? l : x)) }), setEdit(null))} />}
      {newCustomer !== null && (
        <Dialog title="New customer" onClose={() => setNewCustomer(null)}>
          <CustomerForm start={{ typed: newCustomer }} owner={owner} shopState={shop.stateCode} defaultLimit={shop.defaultCreditLimit} onCancel={() => setNewCustomer(null)}
            onSaved={(c) => {
              const made: Buyer = { ...c, balance: 0, oldestDays: 0, creditLimit: shop.defaultCreditLimit };
              setAdded([made, ...added]);
              pickCustomer(made);
              setNewCustomer(null);
              router.refresh();
            }} />
        </Dialog>
      )}
      {ask && (
        <Dialog title={owner ? "Save this bill?" : "This needs the owner's OK"} onClose={() => (setAsk(null), setPin(""), setError(null))}>
          <ul className="warn mb-4 space-y-2">{ask.map((t) => <li key={t}>{t}</li>)}</ul>
          {owner ? (
            <div className="flex gap-3"><button type="button" className="btn btn-main" autoFocus disabled={busy} onClick={() => save({ ownerOk: true })}>Save anyway</button><button type="button" className="btn" onClick={() => setAsk(null)}>Go back</button></div>
          ) : (
            <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), save({ ownerPin: pin }))}>
              <PinBox value={pin} onChange={setPin} autoFocus />
              <button className="btn btn-main w-full" disabled={busy || pin.length < 4}>Save with the owner&apos;s PIN</button>
              <p className="text-center text-muted">Owner not here?</p>
              <button type="button" className="btn w-full" disabled={busy} onClick={askOwner}>Hold the bill and ask the owner</button>
            </form>
          )}
          <div className="mt-3"><Problem error={error} /></div>
        </Dialog>
      )}
    </div>
  );
}

function PayChips({ value, onPick, onCredit, credit }: { value: Method | null; onPick: (m: Method) => void; onCredit?: boolean; credit?: () => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {METHODS.map((m) => <button key={m} type="button" className="chip rounded-xl" aria-pressed={value === m} onClick={() => onPick(m)}>{METHOD_NAME[m]}</button>)}
      {credit && <button type="button" className="chip col-span-2 rounded-xl" aria-pressed={!!onCredit} onClick={credit}>Nothing now, all on credit</button>}
    </div>
  );
}

function DoneView({ done, shop, onNew }: { done: Done; shop: string; onNew: () => void }) {
  if (done.kind === "asked")
    return (
      <div className="mx-auto w-full max-w-md space-y-4 pt-6">
        <h1>Sent to the owner</h1>
        <p>The bill is held. When the owner answers, a number shows on the Bill button. Open the bill under Held bills to save it.</p>
        <button type="button" className="btn btn-main w-full" onClick={onNew} autoFocus>Next bill</button>
      </div>
    );
  const { bill } = done, url = `/api/files/bill/${bill.id}`;
  return (
    <div className="mx-auto w-full max-w-md space-y-4 pt-6" role="status">
      <h1>Bill {bill.number} is saved</h1>
      <div className="card space-y-1">
        <p className="text-3xl font-semibold tabular-nums">{inr(bill.total)}</p>
        <p className="text-muted">{bill.credit ? `${inr(bill.paid)} paid, ${inr(bill.credit)} on credit` : "Fully paid"}</p>
        {bill.change > 0 && <p className="good mt-3 text-xl">Give back {inr(bill.change)}</p>}
      </div>
      {bill.total !== done.expected && <Problem>This bill had already been saved for {inr(bill.total)} before your last change. Open it to check. You can cancel it and make a new one.</Problem>}
      <div className="flex flex-wrap gap-3 *:flex-1">
        <Print url={url} />
        <Send url={url} name={`Bill ${bill.number}`} phone={done.phone} text={`${shop}: bill ${bill.number}, ${inr(bill.total)}${bill.credit ? `. To pay: ${inr(bill.credit)}` : ""}`} />
      </div>
      <button type="button" className="btn btn-main w-full" onClick={onNew} autoFocus>Next bill</button>
      <Link className="link w-full justify-center" href={`/bills/${bill.id}`}>Open this bill</Link>
    </div>
  );
}
