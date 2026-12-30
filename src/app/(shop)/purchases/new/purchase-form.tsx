"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { calcPurchase } from "@/lib/bill-math";
import { readGst, type DraftGst } from "@/lib/draft";
import { count, sizeText } from "@/lib/labels";
import { inr, rupees, parseQty, parseRupees } from "@/lib/money";
import type { Item, Size, Supplier } from "@/server/queries";
import { Field, Head, Problem, Words } from "@/ui/bits";
import { call, newId, useCall } from "@/ui/call";
import { Dialog } from "@/ui/dialog";
import { GstBox, Num, Rupees } from "@/ui/fields";
import { Avatar, goodsIcon, Icon, Pic } from "@/ui/icons";
import { ItemPicker } from "@/ui/items";
import { PersonPicker, SupplierForm } from "@/ui/people";

export const PURCHASE_GST = ["none", "percent", "amount"] as const;
type PurchaseGst = DraftGst & { mode: (typeof PURCHASE_GST)[number] };
type Line = { item: Item; size: Size; qty: string; cost: string };

/** What came in, from whom and at what rate. A worker enters the counts, the owner the rates. */
export function PurchaseForm({ items, suppliers, owner, today }: { items: Item[]; suppliers: Supplier[]; owner: boolean; today: string }) {
  const router = useRouter();
  const [requestId] = useState(newId);
  const [supplier, setSupplier] = useState<Supplier | null>(null), [who, setWho] = useState(""), [adding, setAdding] = useState<string | null>(null);
  const [billNo, setBillNo] = useState(""), [date, setDate] = useState(today), [note, setNote] = useState(""), [tax, setTax] = useState<PurchaseGst>({ mode: "none", text: "" });
  const [lines, setLines] = useState<Line[]>([]), [search, setSearch] = useState(""), [tried, setTried] = useState(false);
  const { busy, error, setError, run } = useCall();
  const searchBox = useRef<HTMLInputElement>(null);
  const change = (id: string, more: Partial<Line>) => (setLines(lines.map((l) => (l.size.id === id ? { ...l, ...more } : l))), setError(null));
  const problem = (l: Line) => (!parseQty(l.qty) ? "Enter how many" : l.cost.trim() && parseRupees(l.cost) === null ? "Check the rate" : "");
  const add = (item: Item, size: Size) => {
    setSearch("");
    if (!lines.some((l) => l.size.id === size.id)) flushSync(() => setLines([...lines, { item, size, qty: "", cost: "" }]));
    document.getElementById(`in-${size.id}`)?.focus();
  };
  const goods = lines.map((l) => ({ qty: parseQty(l.qty) ?? 0, cost: l.cost.trim() ? parseRupees(l.cost) : null }));
  const { gst, problem: gstProblem } = readGst(tax, calcPurchase(goods, { mode: "none", value: 0 }).taxable), t = calcPurchase(goods, gst ?? { mode: "none", value: 0 });
  const save = (again: boolean) => run(async () => {
    setTried(true);
    if (!supplier || !lines.length || lines.some(problem) || !date || (owner && gstProblem)) return;
    const { id } = await call("savePurchase", { requestId, supplierId: supplier.id, supplierBillNo: billNo, receivedOn: date, note, again, ...(owner && { gst: { mode: tax.mode, value: gst!.value } }), items: lines.map((l) => ({ stockItemId: l.size.id, qty: parseQty(l.qty)!, cost: l.cost.trim() ? parseRupees(l.cost) : null })) });
    router.replace(`/purchases/${id}`);
    router.refresh();
  });
  return (
    <form className="page max-w-[860px]" onSubmit={(e) => (e.preventDefault(), save(false))}>
      <Head title="New purchase" back="/purchases" />
      <div className="grid gap-3.5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)]">
        {supplier ? <div><span className="label">Supplier</span><p className="flex min-h-[52px] items-center gap-2.5 rounded-xl bg-soft pr-1 pl-2.5 font-bold"><Avatar name={supplier.name} size={34} /><span className="min-w-0 flex-1 truncate">{supplier.name}</span><button type="button" className="btn btn-white" onClick={() => setSupplier(null)}>Change</button></p></div>
          : <PersonPicker label="Supplier" showLabel people={suppliers.map((s) => ({ kind: "supplier" as const, id: s.id, name: s.name, phone: s.phone, ...(s.balance !== null && { balance: -s.balance }) }))} text={who} onText={setWho} placeholder="Name" onPick={(p) => (setSupplier({ ...p, balance: null }), setWho(""))} onNew={setAdding} newWord="supplier" invalid={tried && !supplier} autoFocus />}
        <Field label="Their bill number"><input className="field" maxLength={40} value={billNo} onChange={(e) => setBillNo(e.target.value)} autoComplete="off" /></Field>
        <Field label="Date"><input className="field" type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
      </div>
      <ItemPicker items={items} everySize text={search} onText={setSearch} onPick={add} inputRef={searchBox} label="Add what came in" />
      {lines.length > 0 && (
        <div className="list">
          {lines.map((l, i) => {
            const bad = error?.lines?.[i] ?? (tried ? problem(l) : ""), qty = parseQty(l.qty);
            return (
              <div key={l.size.id} className="row flex-wrap">
                <Pic name={goodsIcon(l.item.word)} />
                <Words className="min-w-[200px]" name={[l.item.name, sizeText(l.size, l.item.dimUnit)].filter(Boolean).join(", ")} sub={`${count(l.size.qty, l.item.word)} now${qty ? `, then ${Math.round((l.size.qty + qty) * 1000) / 1000}` : ""}`} bad={bad} />
                <span className="flex items-end gap-2 max-md:w-full max-md:pl-[55px]">
                  <label className="w-24 max-md:flex-1"><span className="mb-1 block text-[14px] font-medium text-muted">Count</span><Num id={`in-${l.size.id}`} className="field-small min-h-12" bad={!!bad && !qty} value={l.qty} onChange={(e) => change(l.size.id, { qty: e.target.value })} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), searchBox.current?.focus())} /></label>
                  {owner && <label className="w-36 max-md:flex-[1.6]"><span className="mb-1 block text-[14px] font-medium text-muted">Rate per {l.item.word}</span><Rupees small className="min-h-12" value={l.cost} onChange={(e) => change(l.size.id, { cost: e.target.value })} /></label>}
                  <button type="button" aria-label={`Remove ${l.item.name}`} className="icon-btn mb-0.5 bg-transparent text-muted" onClick={() => setLines(lines.filter((x) => x !== l))}><Icon name="x" size={19} /></button>
                </span>
              </div>
            );
          })}
        </div>
      )}
      <Field label="Remarks"><input className="field" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      {owner && lines.length > 0 && (
        <dl className="tray totals">
          <dt>Items</dt><dd>{rupees(t.taxable, true)}</dd>
          <div className="col-span-2"><GstBox modes={PURCHASE_GST} value={tax} bad={tried && !!gstProblem} onChange={(g) => (setTax(g), setError(null))} /></div>
          {tax.mode !== "none" && <><dt>GST</dt><dd>{rupees(t.gst, true)}</dd></>}
          {t.roundOff !== 0 && <><dt className="text-muted">Rounding</dt><dd className="text-muted">{rupees(t.roundOff, true)}</dd></>}
          <dt className="sum">Total</dt><dd className="sum" data-testid="total">{inr(t.total)}</dd>
        </dl>
      )}
      <p className="hint text-[15px]">{owner ? "The total is added to what the shop owes the supplier. Rates can be added later. Workers never see them." : "The owner adds the rates later."}</p>
      {tried && !error && (!supplier ? <Problem>Choose the supplier</Problem> : !lines.length ? <Problem>Add what came in</Problem> : lines.some(problem) ? <Problem>Fix the lines marked in orange</Problem> : owner && gstProblem && <Problem>{gstProblem}</Problem>)}
      <Problem error={error} />
      <div className="bar">{error?.code === "repeat" ? <button type="button" className="btn btn-main" disabled={busy} onClick={() => save(true)}>Save it anyway</button> : <button className="btn btn-main" disabled={busy}>{busy ? "Saving" : "Save purchase"}</button>}</div>
      {adding !== null && <Dialog title="New supplier" onClose={() => setAdding(null)}><SupplierForm owner={owner} start={{ name: adding }} onSaved={(s) => (setSupplier({ ...s, balance: null }), setAdding(null), setWho(""), router.refresh())} /></Dialog>}
    </form>
  );
}
