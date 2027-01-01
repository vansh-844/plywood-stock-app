"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { overLimit } from "@/lib/block";
import { showDay } from "@/lib/dates";
import { emptyDraft, hadDiscount, newLine, readDraft, toBill, workOut, type Draft, type DraftLine } from "@/lib/draft";
import { STATES } from "@/lib/gst";
import { count, rateUnit } from "@/lib/labels";
import { inr, rupees, toInput } from "@/lib/money";
import type { Customer, Driver, Held, Item, Shop, Size, Supplier } from "@/server/queries";
import { Field, H2, More, Note, Problem } from "@/ui/bits";
import { call, newId, useCall, wide } from "@/ui/call";
import { DeliveryFields } from "@/ui/delivery";
import { Confirm, Dialog } from "@/ui/dialog";
import { GstBox, Num, Rupees } from "@/ui/fields";
import { Avatar, goodsIcon, Icon, Pic } from "@/ui/icons";
import { ItemPicker } from "@/ui/items";
import { useLeave } from "@/ui/leave";
import { CustomerForm, owesText, PersonPicker, PinBox } from "@/ui/people";
import { DoneView, HeldList, LeaveBox, PayBox, payWords, TakePayment, type Done } from "./boxes";
import { LastPaid, useLastPrices } from "./last-price";
import { LineEditor } from "./line-editor";
import { KINDS } from "./new-bill-bones";

type Props = {
  items: Item[]; customers: Customer[]; drivers: Driver[]; suppliers: Supplier[]; shop: Shop; today: string; held: Held[]; owner: boolean;
  copy: { id: string; number: string; customerId: string | null; saleType: Draft["saleType"]; lines: DraftLine[]; gone: string[] } | null; start: { customer: string | null; item: string | null; held: string | null };
};
type Extra = "date" | "charges" | "gst" | "remarks";

const CHECK_PRICES = "Discounts are no longer given, so the one on this bill is gone. Check the prices.";

export function NewBill({ items, customers, drivers, suppliers, today, shop, held, owner, copy, start }: Props) {
  const router = useRouter();
  // Only kept here, on purpose: whoever leaves starts again from retail or wholesale
  const [d, setD] = useState<Draft>(() => emptyDraft(newId()));
  /** A held bill as it was opened. Leaving it unchanged loses nothing */
  const [opened, setOpened] = useState<Draft | null>(null);
  const [added, setAdded] = useState<Customer[]>([]);
  const [search, setSearch] = useState(""), [who, setWho] = useState("");
  const [extra, setExtra] = useState<Extra | null>(null), [box, setBox] = useState<"pay" | "take" | null>(null);
  const [edit, setEdit] = useState<{ item: Item; line: DraftLine; isNew: boolean } | null>(null);
  const [newCustomer, setNewCustomer] = useState<string | null>(null);
  const [showBuyer, setShowBuyer] = useState(false);
  const [ask, setAsk] = useState<string[] | null>(null), [pin, setPin] = useState("");
  const [done, setDone] = useState<Done | null>(null);
  const [tried, setTried] = useState(false), [say, setSay] = useState("");
  const [sure, setSure] = useState<"clear" | Held | null>(null);
  const { busy, error, setError, run } = useCall();
  const searchBox = useRef<HTMLInputElement>(null), whoBox = useRef<HTMLInputElement>(null), driverBox = useRef<HTMLInputElement>(null), saveButton = useRef<HTMLButtonElement>(null);

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const people = useMemo(() => [...added.filter((a) => !customers.some((c) => c.id === a.id)), ...customers], [added, customers]);
  const customer = people.find((c) => c.id === d.customerId) ?? null;
  const home = customer?.gstin?.slice(0, 2) ?? customer?.stateCode ?? shop.stateCode;
  const place = home !== shop.stateCode && !d.atShop ? home : shop.stateCode;
  const w = workOut(d, byId, place !== shop.stateCode);
  const total = w.bill?.total ?? 0, tax = w.bill ? w.bill.cgst + w.bill.sgst + w.bill.igst : 0;
  const lastPrices = useLastPrices(d.customerId);
  const over = customer && overLimit(customer, w.credit), stop = !!over && !d.approvalId;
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
  const nobody = { name: "", phone: "", address: "" };
  /** Null: a walk-in, who has no account and pays now. After a walk-in, a party is on credit again. */
  function pickCustomer(id: string | null) {
    setWho("");
    setShowBuyer(false);
    flushSync(() => set({ customerId: id, walkIn: !id, atShop: false, buyer: nobody, ...(!id || d.walkIn ? { pay: [], supplier: null } : {}) }));
    if (wide()) searchBox.current?.focus();
  }
  const changeCustomer = () => (flushSync(() => set({ customerId: null, walkIn: false, atShop: false, buyer: nobody, ...(d.walkIn && { pay: [], supplier: null }) })), whoBox.current?.focus());
  function pickType(saleType: "retail" | "wholesale") {
    const drop = saleType === "wholesale" && d.walkIn;
    flushSync(() => set({ saleType, ...(drop && { walkIn: false, buyer: nobody, pay: [], supplier: null }) }));
    if (!wide()) return;
    if (d.customerId || (d.walkIn && !drop)) searchBox.current?.focus();
    else whoBox.current?.focus();
  }

  const holdInput = (x: Draft, worked = w) => ({ label: people.find((c) => c.id === x.customerId)?.name ?? x.buyer.name, total: worked.bill?.total ?? 0, draft: { ...x, approvalId: null }, heldId: x.heldId });
  function reset() {
    setD(emptyDraft(newId()));
    setOpened(null);
    setSearch("");
    setExtra(null);
    setBox(null);
    setEdit(null);
    setSay("");
    setError(null);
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
    if (d.lines.length && d !== opened) await call("holdBill", holdInput(d));
    const bill = { ...readDraft(h.draft, newId()), heldId: h.id, approvalId: h.approval === "allowed" ? h.approvalId : null };
    reset();
    setD(bill);
    setOpened(bill);
    setShowBuyer(!!bill.buyer.name);
    setSay(hadDiscount(h.draft) ? CHECK_PRICES : "");
    router.refresh();
  });
  const dropHeld = (h: Held) => run(async () => {
    await call("dropHeld", { id: h.id });
    if (d.heldId === h.id) set({ heldId: null, approvalId: null });
    router.refresh();
  });

  // What was just opened may be under the bar
  useEffect(() => { if (extra) document.getElementById("extra")?.scrollIntoView({ block: "nearest" }); }, [extra]);

  // Links from other pages: ?customer=, ?item=, ?copy=, ?held=. Used once, then taken off the address
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const item = start.item && items.find((i) => i.sizes.some((s) => s.id === start.item)), h = held.find((x) => x.id === start.held);
    if (location.search) history.replaceState(null, "", "/bills/new");
    queueMicrotask(() => {
      if (h) openHeld(h);
      else if (copy) {
        setD({ ...emptyDraft(newId()), saleType: copy.saleType, customerId: copy.customerId, walkIn: copy.saleType === "retail" && !copy.customerId, lines: copy.lines, copiedFrom: copy.id });
        setSay(`Copied from bill ${copy.number} at today's prices.` + (copy.gone.length ? ` No longer sold: ${copy.gone.join(", ")}.` : ""));
      } else {
        if (start.customer) set({ customerId: start.customer });
        if (item) pickItem(item, item.sizes.find((s) => s.id === start.item)!);
      }
    });
  });

  const save = (more: { ownerOk?: boolean; ownerPin?: string } = {}) => run(async () => {
    setTried(true);
    setSay("");
    if (!d.saleType) return;
    if (!customer && !d.walkIn) return void whoBox.current?.focus();
    if (!d.lines.length) return void searchBox.current?.focus();
    const bad = w.lines.find((l) => l.problem)?.line.key;
    if (bad) return void (document.getElementById(`line-${bad}`)?.scrollIntoView({ block: "center" }), wide() && document.getElementById(`qty-${bad}`)?.focus({ preventScroll: true }));
    if (w.chargeProblem) return setExtra("charges");
    if (w.gstProblem) return setExtra("gst");
    if (w.payProblem) return setBox("pay");
    try {
      const r = await call("saveBill", { ...toBill(d, w, place), ...more });
      if ("needsOk" in r && r.needsOk) return setAsk(r.needsOk);
      setDone({ kind: "saved", to: d.supplier && w.toSupplier ? { name: d.supplier.text, amount: w.toSupplier } : null, bill: r.saved!, expected: total, phone: customer?.phone || d.buyer.phone });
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

  const leave = useLeave(d.lines.length > 0 && d !== opened, () => (reset(), setDone(null)));
  const toSearch = (e: KeyboardEvent) => e.key === "Enter" && !e.ctrlKey && !e.metaKey && (e.preventDefault(), searchBox.current?.focus());

  if (done) return <DoneView done={done} shop={shop} onNew={() => setDone(null)} />;

  const lineError = (i: number) => error?.lines?.[i] ?? (tried ? w.lines[i].problem : "");
  const n = d.lines.length, others = held.filter((h) => h.id !== d.heldId);
  const heldList = <HeldList held={others} busy={busy} onOpen={openHeld} onRemove={setSure} />;
  const removeHeld = sure && sure !== "clear" && <Confirm title={`Remove the held bill for ${sure.label}?`} button="Remove" onYes={() => dropHeld(sure)} onClose={() => setSure(null)} />;
  const back = <Link href="/sales" aria-label="Back" className="icon-btn"><Icon name="back" size={21} weight={2.1} /></Link>;
  const leaveBox = leave.asking && <LeaveBox text={`${count(n, "item")}, ${inr(total)}${customer ? ` for ${customer.name}` : ""}`} busy={busy} error={error} onStay={leave.stay} onLeave={leave.go}
    onHold={() => run(async () => { await call("holdBill", holdInput(d)); router.refresh(); leave.go(); })} />;
  if (!d.saleType)
    return (
      <div className="page max-w-[720px]">
        <header data-back className="flex items-center gap-3">{back}<h1>New bill</h1></header>
        {say && <Note kind="good" role="status">{say}</Note>}
        <Problem error={error} />
        <div role="group" aria-label="Kind of sale" className="grid gap-3 sm:grid-cols-2">
          {KINDS.map(([t, name, sub, icon], i) => (
            <button key={t} type="button" autoFocus={i === 0 && wide()} className="flex min-h-[104px] items-center gap-4 rounded-[20px] bg-soft p-5 text-left [--fill:white] hover:bg-soft2" onClick={() => pickType(t)}>
              <Pic name={icon} size={56} /><span className="min-w-0 flex-1"><span className="title block font-bold">{name}</span><span className="hint block text-[15.5px]">{sub}</span></span><Icon name="next" weight={2.2} />
            </button>
          ))}
        </div>
        {others.length > 0 && <section aria-label="Held bills"><H2>Held bills</H2>{heldList}</section>}
        {removeHeld}
        {leaveBox}
      </div>
    );

  const Word = wholesale ? "Party" : "Customer", noOne = !customer && !d.walkIn;
  const wrong = !tried ? "" : noOne ? `Choose the ${oneWord}` : !n ? "Add an item first" : w.lines.some((l) => l.problem) ? "Fix the lines marked in orange" : w.chargeProblem || w.gstProblem;
  const pay = payWords(d, w, customer), charges = w.freight + w.other;
  const gstWord = { item: "By item", percent: `${d.gst.text || 0}%`, amount: `₹${d.gst.text || 0}`, none: "No GST" }[d.gst.mode];
  const chips: [Extra, string, boolean][] = [["date", `Bill date: ${showDay(d.date || today, today)}`, true], ["charges", charges ? `Freight and charges: ${inr(charges)}` : "Freight and charges", !!charges], ["gst", `GST: ${gstWord}`, true], ["remarks", d.note ? `Remarks: ${d.note}` : "Remarks", !!d.note]];
  const toDriver = () => (driverBox.current ?? saveButton.current)?.focus();
  const anyBox = !!(edit || box || ask || sure || leave.asking) || newCustomer !== null;
  return (
    <div className="split flex flex-1 flex-col md:min-h-dvh" onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && (!anyBox || box === "pay") && (e.preventDefault(), setBox(null), save())}>
      <div className="mx-auto flex w-full max-w-[964px] flex-1 flex-col md:px-8 md:pt-[26px]">
        <header data-back className="flex flex-wrap items-center gap-x-2 gap-y-3 md:gap-3">
          {back}
          <h1 className="flex-1 whitespace-nowrap">{d.heldId ? "Held bill" : "New bill"}</h1>
          {n > 0 && <span className="flex gap-1"><button type="button" className="btn" onClick={hold} disabled={busy}><Icon name="pause" size={19} /><span>Hold<span className="max-md:sr-only"> this bill</span></span></button><button type="button" className="btn btn-ghost max-md:px-3" onClick={() => setSure("clear")}>Clear</button></span>}
          <div role="group" aria-label="Kind of sale" className="seg w-full md:w-60">
            {(["retail", "wholesale"] as const).map((t) => <button key={t} type="button" className="capitalize" aria-pressed={d.saleType === t} onClick={() => pickType(t)}>{t}</button>)}
          </div>
        </header>
        {say && <Note kind="good" role="status" className="mt-3.5">{say}</Note>}

        <Part name={Word} hint="Who is buying">
          {noOne ? (
            <div>
              <PersonPicker label={Word} newWord={oneWord} inputRef={whoBox} people={people.map((c) => ({ ...c, kind: "customer" as const }))} text={who} onText={setWho} placeholder="Name or phone number"
                first={!wholesale && { label: "Walk-in, no name", sub: "Pays now, in full", icon: "shop", onPick: () => pickCustomer(null) }} onPick={(p) => pickCustomer(p.id)} onNew={setNewCustomer} invalid={error?.code === "customer" || tried} />
              {tried && <span className="bad mt-1.5">Choose the {oneWord}</span>}
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-2xl bg-soft p-3 [--fill:white]">
              {customer ? <Avatar name={customer.name} size={46} /> : <Pic name="shop" size={46} />}
              <div className="min-w-0 flex-1">
                <p className="text-[17px] leading-tight font-bold break-words">{customer?.name ?? "Walk-in, no name"}</p>
                <p className="hint mt-0.5">{customer ? <>{owesText(customer.balance)}. Limit {inr(customer.creditLimit)}, {count(customer.paymentDays, "day")} to pay</> : "Pays now, in full"}</p>
              </div>
              <button type="button" className="btn btn-white" onClick={changeCustomer} aria-label={`Change the ${oneWord}`}>Change</button>
            </div>
          )}
          {d.walkIn && !showBuyer && <button type="button" className="link self-start" onClick={() => setShowBuyer(true)}>Write a name on the bill</button>}
          {((d.walkIn && showBuyer) || (customer && !customer.address && (error?.code === "address" || d.buyer.address))) && (
            <div className="grid gap-3 sm:grid-cols-2">
              {d.walkIn && <>
                <Field label="Name on the bill"><input className="field" value={d.buyer.name} maxLength={120} onChange={(e) => set({ buyer: { ...d.buyer, name: e.target.value } })} /></Field>
                <Field label="Phone number"><input className="field" type="tel" value={d.buyer.phone} maxLength={16} onChange={(e) => set({ buyer: { ...d.buyer, phone: e.target.value } })} /></Field>
              </>}
              <Field label="Address" className="sm:col-span-2"><input className="field" value={d.buyer.address} maxLength={300} onChange={(e) => set({ buyer: { ...d.buyer, address: e.target.value } })} /></Field>
            </div>
          )}
          {over && d.approvalId && <Note kind="good">The owner allowed this bill over the credit limit</Note>}
          {over && stop && (
            <Note role="alert">
              <p className="text-[17px] font-bold">Over the credit limit</p>
              <p className="mt-1">{over.text}{!owner && " Only the owner can allow this bill."}</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button type="button" className="btn btn-white" onClick={() => setBox("take")}>Take a payment now</button>
                <button type="button" className="btn btn-white" onClick={() => router.refresh()}>Check again</button>
              </div>
            </Note>
          )}
        </Part>

        <Part name="Items" hint={n ? count(n, "item") : "What they take"}>
          {n > 0 && (
            <div className="list @container -mt-2">
              <div className={`hidden border-b border-line pb-2.5 text-[14px] font-semibold text-muted md:@[560px]:grid ${COLS}`}>
                <span>Item</span><span className="text-center">Count</span><span>Price</span><span className="text-right">Amount</span><span />
              </div>
              {w.lines.map((l, i) => {
                const item = l.item, bad = lineError(i), key = l.line.key;
                const open = () => item && setEdit({ item: item as Item, line: l.line, isNew: false });
                const note = <>{bad && <span className="bad">{bad}</span>}{l.short ? <span className="bad">{l.short}</span> : l.size && <span className="hint block">{count(l.size.qty, item!.word)} in stock</span>}</>;
                const last = item ? lastPrices[item.id] : undefined;
                const facts = [l.sizeText, l.detail].filter(Boolean).join(", ");
                const cutNote = l.line.cut && !l.problem ? (l.size ? `Cut from ${count(l.stockQty, item!.word)}` : "Made to order") : "";
                return (
                  <div key={key} id={`line-${key}`}>
                    <button type="button" onClick={open} className="row md:hidden">
                      <Pic name={goodsIcon(item?.word)} />
                      <span className="min-w-0 flex-1">
                        <span className="name">{item?.name ?? "Item"}</span>
                        <span className="hint block">{item ? count(l.qty, item.word) : ""}{l.sizeText && ` of ${l.sizeText}`}{item && !l.problem && `, ${inr(l.rate)} per ${rateUnit(item.unit, item.word)}`}</span>
                        {cutNote && <span className="hint block">{cutNote}</span>}
                        {note}
                        <LastPaid last={last} rate={l.rate} today={today} />
                      </span>
                      <span className="num amount">{inr(l.net)}</span>
                    </button>
                    <div className={`hidden items-center border-b border-line py-3 md:grid ${COLS}`}>
                      <span className="flex min-w-0 items-center gap-3 @max-[560px]:col-span-full">
                        <Pic name={goodsIcon(item?.word)} />
                        <span className="min-w-0">
                          <span className="block leading-snug font-semibold">{item?.name ?? "Item"}</span>
                          {item?.unit === "sqft" ? <button type="button" onClick={open} className="block py-0.5 text-left text-[14.5px] leading-snug text-muted underline underline-offset-[3px]">{facts || "Choose the size"}{cutNote && `. ${cutNote}`}</button>
                            : <span className="hint block">{item && `per ${rateUnit(item.unit, item.word)}`}</span>}
                          {note}
                          <LastPaid last={last} rate={l.rate} today={today} onUse={() => setLine(key, { rate: toInput(last!.rate) || "0" })} />
                        </span>
                      </span>
                      <Num id={`qty-${key}`} aria-label={`Count of ${item?.name}`} bad={!!bad && !l.qty} value={l.line.qty} onChange={(e) => setLine(key, { qty: e.target.value })} className="field-small scroll-my-28 text-center" onKeyDown={toSearch} />
                      <Rupees small aria-label={`Price of ${item?.name}`} value={l.line.rate} onChange={(e) => setLine(key, { rate: e.target.value })} className="scroll-my-28" onKeyDown={toSearch} />
                      <span className="num font-bold">{rupees(l.net)}</span>
                      <button type="button" onClick={() => removeLine(key)} aria-label={`Remove ${item?.name}`} className="icon-btn -mr-2 bg-transparent text-muted"><Icon name="x" size={19} /></button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <ItemPicker items={items} text={search} onText={setSearch} onPick={pickItem} inputRef={searchBox} invalid={tried && !n} onKey={(e) => n > 0 && e.key === "Enter" && !e.ctrlKey && !e.metaKey && !search.trim() && (e.preventDefault(), toDriver())} />
          {!n && <p className="hint text-[15px]">{items.length ? "Type part of a name, a size or a brand. Shop words like sunmica work too." : <>There are no items yet. {owner ? <Link className="link" href="/stock/new">Add the first item</Link> : "Ask the owner to add them."}</>}</p>}
        </Part>

        <Part name="Driver" hint="If it is delivered">
          <DeliveryFields value={d.delivery} onChange={(delivery) => set({ delivery })} drivers={drivers} driverRef={driverBox} onDone={() => wide() && saveButton.current?.focus()} />
        </Part>

        <Part name="Extras" hint="Only if needed" last>
          <div className="flex flex-wrap gap-2">
            {chips.map(([k, name, has]) => <button key={k} type="button" className="chip max-w-full" aria-expanded={extra === k} onClick={() => setExtra(extra === k ? null : k)}>{!has && <Icon name="plus" size={17} />}<span className="truncate">{name}</span></button>)}
          </div>
          <div id="extra" className="scroll-mb-[250px] empty:hidden md:scroll-mb-28">
          {extra === "date" && <Field label="Bill date"><input className="field" type="date" value={d.date || today} max={today} min={owner ? undefined : `${today.slice(0, 7)}-01`} onChange={(e) => set({ date: e.target.value === today ? "" : e.target.value })} /></Field>}
          {extra === "charges" && (
            <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3">
              <Field label="Freight" className="max-md:col-span-2"><Rupees value={d.freight} placeholder="0" onChange={(e) => set({ freight: e.target.value })} autoFocus /></Field>
              <Field label="Other charge"><Rupees value={d.other.amount} placeholder="0" onChange={(e) => set({ other: { ...d.other, amount: e.target.value } })} /></Field>
              <Field label="What for"><input className="field" value={d.other.what} maxLength={40} placeholder="Loading" onChange={(e) => set({ other: { ...d.other, what: e.target.value } })} /></Field>
              <p className="hint col-span-full">Added to the total, with no GST on it</p>
            </div>
          )}
          {extra === "gst" && <GstBox modes={GST_MODES} value={d.gst} bad={!!w.gstProblem && tried} onChange={(gst) => set({ gst })} />}
          {extra === "remarks" && <Field label="Remarks" hint="Printed on the bill"><input className="field" value={d.note} maxLength={300} onChange={(e) => set({ note: e.target.value })} autoFocus /></Field>}
          </div>
          {home !== shop.stateCode && d.gst.mode !== "none" && (
            <Field label="Where do the goods go?" hint={place === shop.stateCode ? "CGST and SGST" : "IGST, as it is another state"}>
              <select className="field" value={d.atShop ? "shop" : "home"} onChange={(e) => set({ atShop: e.target.value === "shop" })}>
                <option value="home">To {STATES[home]}</option><option value="shop">They take them here, in {STATES[shop.stateCode]}</option>
              </select>
            </Field>
          )}
          {others.length > 0 && <More title={`Held bills, ${others.length}`}>{heldList}</More>}
        </Part>
      </div>

      <div className="bar bar-stay flex-col md:gap-0">
        <div className="mx-auto flex w-full max-w-[964px] flex-col gap-2 md:px-8 md:py-3">
          {!ask && !leave.asking && (error ? <Problem error={error} /> : wrong && <Problem>{wrong}</Problem>)}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
            <div className="flex min-w-0 flex-1 items-center gap-1.5 max-md:basis-full max-md:justify-between">
              <span className="min-w-0"><span className="block text-[15.5px] leading-snug font-semibold">{pay.title}</span><span className="hint block leading-snug">{pay.sub}</span></span>
              <button type="button" className="link shrink-0 px-1.5" onClick={() => setBox("pay")} aria-label="Change how they pay">Change</button>
            </div>
            <p className="text-right max-md:hidden">
              <span className="block text-[28px] leading-[1.1] font-bold tracking-tight tabular-nums" data-testid="total">{inr(total)}</span>
              {w.bill && <span className="hint">Items {inr(w.lines.reduce((a, l) => a + l.net, 0))}{tax > 0 && `, ${w.bill.igst > 0 ? "IGST" : "GST"} ${inr(tax)}`}{charges > 0 && `, charges ${inr(charges)}`}</span>}
            </p>
            <button ref={saveButton} type="button" className="btn btn-main min-h-[56px] max-md:w-full md:min-w-[170px]" onClick={() => save()} disabled={busy}>
              {stop && !busy && <Icon name="lock" size={19} />}{busy ? "Saving" : stop ? (owner ? "Allow and save" : "Request override") : `Save bill, ${inr(total)}`}
            </button>
          </div>
        </div>
      </div>

      {box === "pay" && <PayBox d={d} w={w} customer={customer} suppliers={suppliers} onChange={set} onClose={() => setBox(null)} />}
      {box === "take" && customer && over && (
        <TakePayment customer={customer} amount={over.owes - customer.creditLimit} today={today} onClose={() => setBox(null)} onSaved={(a) => (setBox(null), setSay(`${inr(a)} from ${customer.name} is saved.`), router.refresh())} />
      )}
      {leaveBox}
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
              setNewCustomer(null);
              pickCustomer(c.id);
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

/** One part of the bill: its name above on a phone, on the left on a laptop. */
const Part = ({ name, hint, last, children }: { name: string; hint: string; last?: boolean; children: ReactNode }) => (
  <section aria-label={name} className={`grid gap-3 py-5 md:grid-cols-[132px_minmax(0,1fr)] md:gap-6 md:py-[22px] ${last ? "" : "border-b border-line"}`}>
    <div><h2>{name}</h2><span className="hint max-md:hidden">{hint}</span></div>
    <div className="flex min-w-0 flex-col gap-3">{children}</div>
  </section>
);

/** One line per item when there is room. With less, the name goes above the boxes. */
const COLS = "gap-x-2.5 gap-y-2 grid-cols-[minmax(52px,78px)_minmax(0,1fr)_minmax(64px,auto)_36px] @[560px]:grid-cols-[minmax(0,1fr)_78px_104px_92px_36px]";
