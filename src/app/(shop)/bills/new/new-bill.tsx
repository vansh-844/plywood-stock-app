"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { overLimit } from "@/lib/block";
import { emptyDraft, hadDiscount, isEmpty, newLine, readDraft, toBill, workOut, type Draft, type DraftLine, type DraftPay } from "@/lib/draft";
import { STATES } from "@/lib/gst";
import { count, METHOD_NAME, METHODS, rateUnit, type Method } from "@/lib/labels";
import { inr, rupees, toInput } from "@/lib/money";
import type { SavedBill } from "@/server/actions/bills";
import type { Customer, Driver, Held, Item, Shop, Size } from "@/server/queries";
import { Answer, Field, Finish, H2, Head, More, Note, Problem, Words } from "@/ui/bits";
import { call, newId, useCall, wide } from "@/ui/call";
import { DeliveryFields } from "@/ui/delivery";
import { Confirm, Dialog } from "@/ui/dialog";
import { GstBox, methodKey, Methods, Num, Rupees } from "@/ui/fields";
import { Print, Send } from "@/ui/files";
import { Avatar, goodsIcon, Icon, Pic } from "@/ui/icons";
import { ItemPicker } from "@/ui/items";
import { CustomerForm, owesText, PersonPicker, PinBox, type Person } from "@/ui/people";
import { useStored } from "@/ui/stored";
import { LastPaid, useLastPrices } from "./last-price";
import { LineEditor } from "./line-editor";

type Props = {
  items: Item[]; customers: Customer[]; drivers: Driver[]; shop: Shop; today: string; held: Held[]; owner: boolean; user: { id: string; name: string }; businessId: string;
  copy: { id: string; number: string; customerId: string | null; saleType: Draft["saleType"]; lines: DraftLine[]; gone: string[] } | null; start: { customer: string | null; item: string | null; held: string | null };
};
type Done = { kind: "saved"; bill: SavedBill; expected: number; phone: string } | { kind: "asked"; id: string; headline: string };

const CHECK_PRICES = "Discounts are no longer given, so the one on this bill is gone. Check the prices.";

export function NewBill({ items, customers, drivers, today, shop, held, owner, user, businessId, copy, start }: Props) {
  const router = useRouter();
  const storeKey = `bill:${businessId}:${user.id}`;
  // A bill typed before discounts went away. Asked once, before the line below writes it back without them
  const [checkPrices] = useState(() => { try { return hadDiscount(JSON.parse(localStorage.getItem(storeKey) ?? "{}")); } catch { return false; } });
  const [d, setD] = useStored<Draft>(storeKey, () => emptyDraft(newId()), (old) => readDraft(old, newId()));
  const [added, setAdded] = useState<Customer[]>([]);
  const [search, setSearch] = useState(""), [who, setWho] = useState("");
  const [step, setStep] = useState<"items" | "pay">("items");
  const [edit, setEdit] = useState<{ item: Item; line: DraftLine; isNew: boolean } | null>(null);
  const [newCustomer, setNewCustomer] = useState<string | null>(null);
  const [showBuyer, setShowBuyer] = useState(!!d.buyer.name);
  const [ask, setAsk] = useState<string[] | null>(null), [pin, setPin] = useState("");
  const [done, setDone] = useState<Done | null>(null);
  const [tried, setTried] = useState(false), [say, setSay] = useState(checkPrices ? CHECK_PRICES : "");
  const [sure, setSure] = useState<"clear" | Held | null>(null);
  const { busy, error, setError, run } = useCall();
  const searchBox = useRef<HTMLInputElement>(null), whoBox = useRef<HTMLInputElement>(null);

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const people = useMemo(() => [...added.filter((a) => !customers.some((c) => c.id === a.id)), ...customers], [added, customers]);
  const customer = people.find((c) => c.id === d.customerId) ?? null;
  const home = customer?.gstin?.slice(0, 2) ?? customer?.stateCode ?? shop.stateCode;
  const place = home !== shop.stateCode && !d.atShop ? home : shop.stateCode;
  const w = workOut(d, byId, place !== shop.stateCode);
  const total = w.bill?.total ?? 0;
  const lastPrices = useLastPrices(d.customerId);
  // Over the credit limit already, or only once it is known how much of this bill goes on credit
  const over = customer && (overLimit(customer, 0) ?? (w.chosen ? overLimit(customer, w.credit) : null)), stop = !!over && !d.approvalId;
  const wholesale = d.saleType === "wholesale", oneWord = wholesale ? "party" : "customer";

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
  const pickCustomer = (c: Pick<Person, "id">) => (setWho(""), setShowBuyer(false), set({ customerId: c.id, atShop: false, buyer: { name: "", phone: "", address: "" } }));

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
    setD({ ...readDraft(h.draft, newId()), heldId: h.id, approvalId: h.approval === "allowed" ? h.approvalId : null });
    setStep("items");
    setSay(hadDiscount(h.draft) ? CHECK_PRICES : "");
    router.refresh();
  });
  const dropHeld = (h: Held) => run(async () => {
    await call("dropHeld", { id: h.id });
    if (d.heldId === h.id) set({ heldId: null, approvalId: null });
    router.refresh();
  });

  // Links from other pages: ?customer=, ?item=, ?copy=, ?held=. Used once, then taken off the address
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const item = start.item && items.find((i) => i.sizes.some((s) => s.id === start.item)), h = held.find((x) => x.id === start.held);
    if (location.search) history.replaceState(null, "", "/bills/new");
    queueMicrotask(() => {
      if (h) openHeld(h);
      else if (copy)
        run(async () => {
          if (!isEmpty(d)) await call("holdBill", holdInput(d));
          setD({ ...emptyDraft(newId()), saleType: copy.saleType, customerId: copy.customerId, lines: copy.lines, copiedFrom: copy.id });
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
    if (!w.ready || w.payProblem || !w.chosen) return;
    if (wholesale && !customer) return void whoBox.current?.focus();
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
    const { id, headline } = await call("askOwner", { bill: toBill(d, w, place), held: holdInput(d) });
    setDone({ kind: "asked", id, headline });
    reset();
    router.refresh();
  });

  if (done) return <DoneView done={done} shop={shop} onNew={() => setDone(null)} />;

  const lineError = (i: number) => error?.lines?.[i] ?? (tried ? w.lines[i].problem : "");
  const payNow = (pay: DraftPay[], onCredit = false) => set({ pay, onCredit });
  const n = d.lines.length, others = held.filter((h) => h.id !== d.heldId);
  const payBy = (method: Method) => (flushSync(() => payNow([{ method, amount: d.pay[0]?.amount ?? "", note: d.pay[0]?.method === method ? d.pay[0].note : "" }])), wide() && document.getElementById("pay-0")?.focus());
  const heldList = others.length > 0 && <HeldList held={others} busy={busy} onOpen={openHeld} onRemove={setSure} />;
  const removeHeld = sure && sure !== "clear" && <Confirm title={`Remove the held bill for ${sure.label}?`} button="Remove" onYes={() => dropHeld(sure)} onClose={() => setSure(null)} />;
  if (!d.saleType)
    return (
      <div className="page max-w-[720px]">
        <Head title="New bill" back="/" />
        {say && <Note kind="good" role="status">{say}</Note>}
        <Problem error={error} />
        <div role="group" aria-label="Kind of sale" className="grid gap-3 sm:grid-cols-2">
          {([["retail", "Retail", "A walk-in or a customer", "shop"], ["wholesale", "Wholesale", "A party, by name", "customers"]] as const).map(([t, name, sub, icon], i) => (
            <button key={t} type="button" autoFocus={i === 0 && wide()} className="flex min-h-[104px] items-center gap-4 rounded-[20px] bg-soft p-5 text-left [--fill:white] hover:bg-soft2" onClick={() => set({ saleType: t })}>
              <Pic name={icon} size={56} /><span className="min-w-0 flex-1"><span className="title block font-bold">{name}</span><span className="hint block text-[15.5px]">{sub}</span></span><Icon name="next" weight={2.2} />
            </button>
          ))}
        </div>
        {heldList}
        {removeHeld}
      </div>
    );
  return (
    <div className="split flex flex-1 flex-col md:min-h-dvh lg:grid lg:grid-cols-[minmax(0,1fr)_360px]"
      onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && (e.preventDefault(), save())}>
      <section className={`@container flex min-w-0 flex-1 flex-col gap-4 md:gap-[18px] md:px-7 md:pt-[26px] md:pb-10 ${step === "pay" ? "max-md:hidden" : ""}`} aria-label="Items">
        <Head title={d.heldId ? "Held bill" : "New bill"} back="/">
          <div role="group" aria-label="Kind of sale" className="seg w-full md:w-[250px]">
            {(["retail", "wholesale"] as const).map((t) => <button key={t} type="button" className="capitalize" aria-pressed={d.saleType === t} onClick={() => set({ saleType: t })}>{t}</button>)}
          </div>
        </Head>
        {say && <Note kind="good" role="status">{say}</Note>}
        {step === "items" && error && <div className="md:hidden"><Problem error={error} /></div>}
        <ItemPicker items={items} text={search} onText={setSearch} onPick={pickItem} inputRef={searchBox} autoFocus={wide()} />

        {n === 0 ? (
          <p className="hint text-[15px]">{items.length ? "Type part of a name, a size or a brand. Shop words like sunmica work too." : <>There are no items yet. {owner ? <Link className="link" href="/stock/new">Add the first item</Link> : "Ask the owner to add them."}</>}</p>
        ) : (
          <div className="list">
            <div className={`hidden border-b border-line pb-2.5 text-[14px] font-semibold text-muted @[600px]:grid ${COLS}`}>
              <span>Item</span><span>Count</span><span>Price</span><span className="text-right">Amount</span><span />
            </div>
            {w.lines.map((l, i) => {
              const item = l.item, bad = lineError(i), key = l.line.key;
              const open = () => item && setEdit({ item: item as Item, line: l.line, isNew: false });
              const note = <>{bad && <span className="bad">{bad}</span>}{l.short ? <span className="bad">{l.short}</span> : l.size && <span className="hint block">{count(l.size.qty, item!.word)} in stock</span>}</>;
              const last = item ? lastPrices[item.id] : undefined;
              const facts = [l.sizeText, l.detail].filter(Boolean).join(", ");
              const cutNote = l.line.cut && !l.problem ? (l.size ? `Cut from ${count(l.stockQty, item!.word)}` : "Made to order") : "";
              return (
                <div key={key}>
                  <button type="button" onClick={open} className="row md:hidden" aria-label={`Change ${item?.name ?? "item"}`}>
                    <Pic name={goodsIcon(item?.word)} />
                    <span className="min-w-0 flex-1">
                      <span className="name">{item?.name ?? "Item"}</span>
                      <span className="hint block">{item ? count(l.qty, item.word) : ""}{facts && `, ${facts}`}</span>
                      {cutNote && <span className="hint block">{cutNote}</span>}
                      {note}
                      <LastPaid last={last} rate={l.rate} today={today} />
                    </span>
                    <span className="num amount">{inr(l.net)}</span>
                  </button>
                  <div className={`hidden items-center border-b border-line py-3 md:grid ${COLS}`}>
                    <span className="flex min-w-0 items-center gap-3 @max-[600px]:col-span-full">
                      <Pic name={goodsIcon(item?.word)} />
                      <span className="min-w-0">
                        <span className="block leading-snug font-semibold">{item?.name ?? "Item"}</span>
                        {item?.unit === "sqft" ? <button type="button" onClick={open} className="block py-0.5 text-left text-[14.5px] leading-snug text-muted underline underline-offset-[3px]">{facts || "Choose the size"}{cutNote && `. ${cutNote}`}</button>
                          : <span className="hint block">{item && `per ${rateUnit(item.unit, item.word)}`}</span>}
                        {note}
                        <LastPaid last={last} rate={l.rate} today={today} onUse={() => setLine(key, { rate: toInput(last!.rate) || "0" })} />
                      </span>
                    </span>
                    <Num id={`qty-${key}`} aria-label={`Count of ${item?.name}`} bad={!!bad && !l.qty} value={l.line.qty} onChange={(e) => setLine(key, { qty: e.target.value })} className="field-small text-center"
                      onKeyDown={(e) => e.key === "Enter" && !e.ctrlKey && !e.metaKey && (e.preventDefault(), searchBox.current?.focus())} />
                    <Rupees small aria-label={`Price of ${item?.name}`} value={l.line.rate} onChange={(e) => setLine(key, { rate: e.target.value })} />
                    <span className="num font-bold">{rupees(l.net)}</span>
                    <button type="button" onClick={() => removeLine(key)} aria-label={`Remove ${item?.name}`} className="icon-btn -mr-2 bg-transparent text-muted"><Icon name="x" size={19} /></button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 empty:hidden">
          {n > 0 && <><button type="button" className="btn" onClick={hold} disabled={busy}><Icon name="pause" size={19} />Hold this bill</button><button type="button" className="btn btn-ghost" onClick={() => setSure("clear")}>Clear</button></>}
        </div>

        {heldList}
        {n > 0 && (
          <div className="bar md:hidden">
            <button type="button" className="btn btn-main justify-between" onClick={() => (setTried(true), (w.ready || (n > 0 && w.lines.every((l) => !l.problem))) && (setTried(false), setStep("pay"), window.scrollTo(0, 0)))}>
              <span>{count(n, "item")}, {inr(total)}</span>{" "}<span className="flex items-center gap-1.5">Payment<Icon name="next" size={18} weight={2.2} /></span>
            </button>
          </div>
        )}
      </section>

      <aside className={`aside flex flex-1 flex-col ${step === "items" ? "max-md:hidden" : ""}`} aria-label="Party and payment">
        <div className="flex flex-1 flex-col gap-4 md:p-6 lg:sticky lg:top-0 lg:min-h-dvh lg:flex-none lg:px-[22px]">
          {step === "pay" && <div className="md:hidden"><Head title="Payment" sub={`${count(n, "item")} on this bill`} onBack={() => setStep("items")} /></div>}

          {customer ? (
            <div className="flex items-center gap-3 rounded-2xl bg-[var(--fill)] p-3">
              <Avatar name={customer.name} size={46} />
              <div className="min-w-0 flex-1">
                <p className="text-[17px] leading-tight font-bold break-words">{customer.name}</p>
                <p className="hint mt-0.5">{owesText(customer.balance)}. Limit {inr(customer.creditLimit)}, {count(customer.paymentDays, "day")} to pay</p>
              </div>
              <button type="button" className="btn" onClick={() => (set({ customerId: null, atShop: false }), requestAnimationFrame(() => whoBox.current?.focus()))}>Change</button>
            </div>
          ) : (
            <div>
              <PersonPicker label={wholesale ? "Party" : "Customer"} showLabel newWord={oneWord} inputRef={whoBox} people={people.map((c) => ({ ...c, kind: "customer" as const }))} text={who} onText={setWho} placeholder="Name or phone number"
                onPick={pickCustomer} onNew={setNewCustomer} invalid={error?.code === "customer" || (tried && wholesale)} />
              {tried && wholesale ? <span className="bad mt-1.5">Choose the party</span> : !wholesale && <p className="hint mt-1.5">Empty for a walk-in</p>}
              {!wholesale && !showBuyer && <button type="button" className="link" onClick={() => setShowBuyer(true)}>Write a name on the bill</button>}
            </div>
          )}
          {over && d.approvalId && <Note kind="good">The owner allowed this bill over the credit limit</Note>}
          {customer && over && stop && (
            <Note role="alert">
              <p className="text-[17px] font-bold">Over the credit limit</p>
              <p className="mt-1.5">{over.text}{!owner && " Only the owner can allow this bill."}</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <Link className="btn btn-white" href={`/payments?customer=${customer.id}`}>Take payment</Link>
                <button type="button" className="btn btn-white" onClick={() => router.refresh()}>Check again</button>
              </div>
            </Note>
          )}
          {((showBuyer && !wholesale) || (customer && !customer.address && error?.code === "address")) && (
            <div className="tray space-y-3.5">
              {!customer && <>
                <Field label="Name on the bill"><input className="field" value={d.buyer.name} maxLength={120} onChange={(e) => set({ buyer: { ...d.buyer, name: e.target.value } })} /></Field>
                <Field label="Phone number"><input className="field" type="tel" value={d.buyer.phone} maxLength={16} onChange={(e) => set({ buyer: { ...d.buyer, phone: e.target.value } })} /></Field>
              </>}
              {!customer?.address && <Field label="Address"><input className="field" value={d.buyer.address} maxLength={300} onChange={(e) => set({ buyer: { ...d.buyer, address: e.target.value } })} /></Field>}
            </div>
          )}
          <Field label="Bill date"><input className="field" type="date" value={d.date || today} max={today} min={owner ? undefined : `${today.slice(0, 7)}-01`} onChange={(e) => set({ date: e.target.value === today ? "" : e.target.value })} /></Field>
          {home !== shop.stateCode && d.gst.mode !== "none" && (
            <Field label="Where do the goods go?" hint={place === shop.stateCode ? "CGST and SGST" : "IGST, as it is another state"}>
              <select className="field" value={d.atShop ? "shop" : "home"} onChange={(e) => set({ atShop: e.target.value === "shop" })}>
                <option value="home">To {STATES[home]}</option><option value="shop">They take them here, in {STATES[shop.stateCode]}</option>
              </select>
            </Field>
          )}

          <More title="Freight and other charges" open={!!(d.freight || d.other.amount)}>
            <Field label="Freight" hint="Added to the total, with no GST on it"><Rupees value={d.freight} placeholder="0" bad={!!w.chargeProblem && !!d.freight && !w.freight && tried} onChange={(e) => set({ freight: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="Other charge"><Rupees value={d.other.amount} placeholder="0" onChange={(e) => set({ other: { ...d.other, amount: e.target.value } })} /></Field>
              <Field label="What for"><input className="field" value={d.other.what} maxLength={40} placeholder="Loading" onChange={(e) => set({ other: { ...d.other, what: e.target.value } })} /></Field>
            </div>
          </More>
          <dl className="tray totals">
            <dt>Items</dt><dd>{rupees(w.lines.reduce((a, l) => a + l.net, 0), true)}</dd>
            <div className="col-span-2"><GstBox modes={GST_MODES} value={d.gst} bad={!!w.gstProblem && tried} onChange={(gst) => set({ gst })} /></div>
            {w.bill && <>
              {d.gst.mode === "none" ? null : w.bill.igst > 0 ? <><dt>IGST</dt><dd>{rupees(w.bill.igst, true)}</dd></> : <><dt>CGST + SGST</dt><dd>{rupees(w.bill.cgst + w.bill.sgst, true)}</dd></>}
              {w.freight > 0 && <><dt>Freight</dt><dd>{rupees(w.freight, true)}</dd></>}
              {w.other > 0 && <><dt className="break-words">{d.other.what || "Other charge"}</dt><dd>{rupees(w.other, true)}</dd></>}
              {w.bill.roundOff !== 0 && <><dt className="text-muted">Rounding</dt><dd className="text-muted">{rupees(w.bill.roundOff, true)}</dd></>}
            </>}
            <dt className="sum">Total</dt><dd className="sum" data-testid="total">{inr(total)}</dd>
          </dl>
          {tried && w.gstProblem && <Problem>{w.gstProblem}</Problem>}
          {tried && w.chargeProblem && <Problem>{w.chargeProblem}</Problem>}

          <fieldset className="min-w-0 space-y-3">
            <legend className="label">How do they pay?</legend>
            {d.pay.length < 2 && <PayTiles value={d.pay[0]?.method ?? null} onPick={payBy} onCredit={d.onCredit} credit={() => payNow([], !d.onCredit)} />}
            {d.pay.map((p, i) => {
              const change = (more: Partial<DraftPay>) => payNow(d.pay.map((x, j) => (j === i ? { ...x, ...more } : x)));
              const rest = i === d.pay.findIndex((x) => !x.amount.trim());
              return (
                <div key={i} className={d.pay.length > 1 ? "tray space-y-3" : "space-y-3"}>
                  {i > 0 && <Methods label="Another way to pay" value={p.method} onPick={(method) => change({ method })} />}
                  <div className="flex items-end gap-2">
                    <Field className="flex-1" label={`${METHOD_NAME[p.method]} received`}>
                      <Rupees id={`pay-${i}`} bad={!!w.payProblem} value={p.amount} placeholder={rest ? rupees(w.pays.find((x) => x.method === p.method)?.amount ?? 0) : "0"} onChange={(e) => change({ amount: e.target.value })}
                        onKeyDown={(e) => { const m = methodKey(e); if (m) (e.preventDefault(), change({ method: m })); else if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) (e.preventDefault(), save()); }} />
                    </Field>
                    {i > 0 && <button type="button" className="btn min-h-[52px]" onClick={() => payNow(d.pay.filter((_, j) => j !== i))}>Remove</button>}
                  </div>
                  {(p.method === "cheque" || p.method === "bank") && <Field label={p.method === "cheque" ? "Cheque number" : "Bank note"}><input className="field" value={p.note} maxLength={200} onChange={(e) => change({ note: e.target.value })} /></Field>}
                </div>
              );
            })}
            {d.pay.length > 0 && <div className="flex flex-wrap gap-x-5 empty:hidden">
              {d.pay.length > 1 && <button type="button" className="link" onClick={() => payNow([])}>Change how they pay</button>}
              {d.pay.length < 4 && w.credit > 0 && <button type="button" className="link" onClick={() => payNow([...d.pay, { method: METHODS.find((m) => !d.pay.some((p) => p.method === m)) ?? "cash", amount: "", note: "" }])}>Add another way</button>}
            </div>}
            {w.payProblem && <Problem>{w.payProblem}</Problem>}
            {tried && w.ready && !w.chosen && <Problem>Choose how they pay</Problem>}
            {w.chosen && w.credit > 0 && <p className="note note-warn">{inr(w.credit)} goes on credit{over ? "" : customer ? `. ${customer.name} will owe ${inr(customer.balance + w.credit)}` : `. Choose a ${oneWord}`}</p>}
            {w.change > 0 && <GiveBack amount={w.change} />}
          </fieldset>

          <Field label="Remarks" hint="Printed on the bill"><input className="field" value={d.note} maxLength={300} onChange={(e) => set({ note: e.target.value })} /></Field>
          <More title="Delivery and driver" open={!!(d.delivery.date || d.delivery.at || d.delivery.driverId)}>
            <p className="hint">All of it is optional and can be filled in later on the bill.</p>
            <DeliveryFields value={d.delivery} onChange={(delivery) => set({ delivery })} drivers={drivers} />
          </More>
          {!ask && <Problem error={error} />}
          {tried && !w.ready && !w.gstProblem && !w.chargeProblem && <Problem>{n ? "Fix the lines marked in orange" : "Add an item first"}</Problem>}
          <div className="bar flex-col lg:mt-auto">
            <button type="button" className="btn btn-main min-h-[60px] flex-none" onClick={() => save()} disabled={busy}>{stop && !busy && <Icon name="lock" size={19} />}{busy ? "Saving" : stop ? (owner ? "Allow and save" : "Request override") : `Save bill, ${inr(total)}`}</button>
            <p className="hint text-center max-md:hidden">Ctrl + Enter saves too</p>
          </div>
        </div>
      </aside>

      {edit && <LineEditor key={edit.line.key} item={edit.item} start={edit.line} isNew={edit.isNew} last={lastPrices[edit.item.id]} today={today} onClose={() => setEdit(null)}
        onRemove={() => (removeLine(edit.line.key), setEdit(null))}
        onSave={(l) => (set({ lines: edit.isNew ? [...d.lines, l] : d.lines.map((x) => (x.key === l.key ? l : x)) }), setEdit(null))} />}
      {sure === "clear" && <Confirm title="Clear everything on this bill?" button="Clear the bill" onYes={reset} onClose={() => setSure(null)} />}
      {removeHeld}
      {newCustomer !== null && (
        <Dialog title={`New ${oneWord}`} onClose={() => setNewCustomer(null)}>
          <CustomerForm start={{ typed: newCustomer }} owner={owner} shop={shop} word={oneWord} onCancel={() => setNewCustomer(null)}
            onSaved={(c) => {
              setAdded([c, ...added]);
              pickCustomer(c);
              setNewCustomer(null);
              router.refresh();
            }} />
        </Dialog>
      )}
      {ask && (
        <Dialog title={owner ? "Save this bill?" : "This needs the owner's OK"} onClose={() => (setAsk(null), setPin(""), setError(null))}>
          <Note className="mb-4"><ul className="space-y-1.5">{ask.map((t) => <li key={t}>{t}</li>)}</ul></Note>
          {owner ? (
            <div className="flex gap-2.5"><button type="button" className="btn btn-main flex-1" autoFocus disabled={busy} onClick={() => save({ ownerOk: true })}>Save anyway</button><button type="button" className="btn btn-big" onClick={() => setAsk(null)}>Go back</button></div>
          ) : (
            <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), save({ ownerPin: pin }))}>
              <PinBox value={pin} onChange={setPin} autoFocus />
              <button className="btn btn-main w-full" disabled={busy || pin.length < 4}>Save with the owner&apos;s PIN</button>
              <p className="text-center text-muted">Owner not here?</p>
              <button type="button" className="btn btn-big w-full" disabled={busy} onClick={askOwner}>Hold the bill and ask the owner</button>
            </form>
          )}
          <div className="mt-3"><Problem error={error} /></div>
        </Dialog>
      )}
    </div>
  );
}

const GST_MODES = ["item", "percent", "amount", "none"] as const;

function HeldList({ held, busy, onOpen, onRemove }: { held: Held[]; busy: boolean; onOpen: (h: Held) => void; onRemove: (h: Held) => void }) {
  return (
    <section aria-label="Held bills">
      <H2>Held bills</H2>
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
    </section>
  );
}

/** One line per item when there is room. With less, the name goes above the boxes. */
const COLS = "gap-x-2.5 gap-y-2 grid-cols-[minmax(52px,64px)_minmax(0,1fr)_minmax(64px,auto)_36px] @[600px]:grid-cols-[minmax(0,1fr)_72px_116px_90px_36px]";

/** The ways to pay stay on the screen after one is picked, so another tap changes it. */
function PayTiles({ value, onPick, onCredit, credit }: { value: Method | null; onPick: (m: Method) => void; onCredit: boolean; credit: () => void }) {
  return (
    <div className="grid grid-cols-4 gap-2">
      {METHODS.map((m) => <button key={m} type="button" className="opt min-h-[52px] items-center px-1" aria-pressed={value === m} onClick={() => onPick(m)}>{METHOD_NAME[m]}</button>)}
      <button type="button" className="opt col-span-4 min-h-12 items-center" aria-pressed={onCredit} onClick={credit}>Nothing now, all on credit</button>
    </div>
  );
}

const GiveBack = ({ amount }: { amount: number }) => (
  <p className="flex items-center justify-between rounded-2xl bg-good px-4 py-3.5 font-bold text-good-ink"><span className="text-lg">Give back</span>{" "}<span className="text-[28px] leading-none tracking-tight tabular-nums">{inr(amount)}</span></p>
);

function DoneView({ done, shop, onNew }: { done: Done; shop: Shop; onNew: () => void }) {
  if (done.kind === "asked")
    return (
      <Finish icon="clock" title="Sent to the owner">
        <p className="text-[17px]">The bill is held. Send the owner a message too, so they see it now. When they answer, a number shows on the Sales button. Open the bill under Held bills to save it.</p>
        <a className="btn btn-big w-full" target="_blank" rel="noopener" href={`https://wa.me/${/^\d{10}$/.test(shop.approvalPhone) ? `91${shop.approvalPhone}` : ""}?text=${encodeURIComponent(`${shop.name}: ${done.headline}. Allow or deny: ${location.origin}/ok/${done.id}`)}`}><Icon name="send" size={19} />Send on WhatsApp</a>
        <button type="button" className="btn btn-main min-h-[60px] w-full" onClick={onNew} autoFocus>Next bill</button>
      </Finish>
    );
  const { bill } = done, url = `/api/files/bill/${bill.id}`;
  return (
    <Finish title={`Bill ${bill.number} is saved`} amount={inr(bill.total)} sub={bill.credit ? `${inr(bill.paid)} paid, ${inr(bill.credit)} on credit` : "Fully paid"}>
      {bill.change > 0 && <GiveBack amount={bill.change} />}
      {bill.total !== done.expected && <Problem>This bill had already been saved for {inr(bill.total)} before your last change. Open it to check. You can cancel it and make a new one.</Problem>}
      <div className="flex flex-wrap gap-2.5 [&>button]:flex-1">
        <Print url={url} className="btn btn-big" />
        <Send url={url} className="btn btn-big" name={`Bill ${bill.number}`} phone={done.phone} text={`${shop.name}: bill ${bill.number}, ${inr(bill.total)}${bill.credit ? `. To pay: ${inr(bill.credit)}` : ""}`} />
      </div>
      <button type="button" className="btn btn-main min-h-[60px] w-full" onClick={onNew} autoFocus>Next bill</button>
      <Link className="link self-center" href={`/bills/${bill.id}`}>Open this bill</Link>
    </Finish>
  );
}
