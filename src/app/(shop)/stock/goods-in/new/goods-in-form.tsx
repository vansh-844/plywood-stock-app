"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { count, sizeText } from "@/lib/labels";
import { inr, parseQty, parseRupees } from "@/lib/money";
import type { Item, Size, Supplier } from "@/server/queries";
import { Field, Head, Problem, Words } from "@/ui/bits";
import { call, newId, useCall } from "@/ui/call";
import { Dialog } from "@/ui/dialog";
import { Num, Rupees } from "@/ui/fields";
import { Avatar, goodsIcon, Icon, Pic } from "@/ui/icons";
import { ItemPicker } from "@/ui/items";
import { PersonPicker, SupplierForm } from "@/ui/people";

type Line = { item: Item; size: Size; qty: string; cost: string };

export function GoodsInForm({ items, suppliers, owner, today }: { items: Item[]; suppliers: Supplier[]; owner: boolean; today: string }) {
  const router = useRouter();
  const [requestId] = useState(newId);
  const [supplier, setSupplier] = useState<Supplier | null>(null), [who, setWho] = useState(""), [adding, setAdding] = useState<string | null>(null);
  const [billNo, setBillNo] = useState(""), [date, setDate] = useState(today), [note, setNote] = useState("");
  const [lines, setLines] = useState<Line[]>([]), [search, setSearch] = useState(""), [tried, setTried] = useState(false);
  const { busy, error, setError, run } = useCall();
  const searchBox = useRef<HTMLInputElement>(null);
  const change = (id: string, more: Partial<Line>) => (setLines(lines.map((l) => (l.size.id === id ? { ...l, ...more } : l))), setError(null));
  const problem = (l: Line) => (!parseQty(l.qty) ? "Enter how many" : l.cost.trim() && parseRupees(l.cost) === null ? "Check the cost" : "");
  const add = (item: Item, size: Size) => {
    setSearch("");
    if (!lines.some((l) => l.size.id === size.id)) flushSync(() => setLines([...lines, { item, size, qty: "", cost: "" }]));
    document.getElementById(`in-${size.id}`)?.focus();
  };
  const save = (again: boolean) => run(async () => {
    setTried(true);
    if (!supplier || !lines.length || lines.some(problem) || !date) return;
    const { id } = await call("saveGoodsIn", { requestId, supplierId: supplier.id, supplierBillNo: billNo, receivedOn: date, note, again, items: lines.map((l) => ({ stockItemId: l.size.id, qty: parseQty(l.qty)!, cost: l.cost.trim() ? parseRupees(l.cost) : null })) });
    router.replace(`/stock/goods-in/${id}`);
    router.refresh();
  });
  const total = lines.reduce((a, l) => a + Math.round((parseRupees(l.cost) ?? 0) * (parseQty(l.qty) ?? 0)), 0);
  return (
    <form className="page max-w-[860px]" onSubmit={(e) => (e.preventDefault(), save(false))}>
      <Head title="Goods came in" back="/stock/goods-in" />
      <div className="grid gap-3.5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)]">
        {supplier ? <div><span className="label">Supplier</span><p className="flex min-h-[52px] items-center gap-2.5 rounded-xl bg-soft pr-1 pl-2.5 font-bold"><Avatar name={supplier.name} size={34} /><span className="min-w-0 flex-1 truncate">{supplier.name}</span><button type="button" className="btn btn-white" onClick={() => setSupplier(null)}>Change</button></p></div>
          : <PersonPicker label="Supplier" showLabel people={suppliers.map((s) => ({ ...s, kind: "supplier" as const }))} text={who} onText={setWho} placeholder="Name" onPick={(p) => (setSupplier(p), setWho(""))} onNew={setAdding} newWord="supplier" invalid={tried && !supplier} autoFocus />}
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
                  {owner && <label className="w-36 max-md:flex-[1.6]"><span className="mb-1 block text-[14px] font-medium text-muted">Cost per {l.item.word}</span><Rupees small className="min-h-12" value={l.cost} onChange={(e) => change(l.size.id, { cost: e.target.value })} /></label>}
                  <button type="button" aria-label={`Remove ${l.item.name}`} className="icon-btn mb-0.5 bg-transparent text-muted" onClick={() => setLines(lines.filter((x) => x !== l))}><Icon name="x" size={19} /></button>
                </span>
              </div>
            );
          })}
        </div>
      )}
      <Field label="Note"><input className="field" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <p className="hint text-[15px]">{owner ? `${total ? `Cost ${inr(total)} before tax. ` : ""}Cost can be added later. Workers never see it.` : "The owner adds the cost later."}</p>
      {tried && !error && (!supplier ? <Problem>Choose the supplier</Problem> : !lines.length ? <Problem>Add what came in</Problem> : lines.some(problem) && <Problem>Fix the lines marked in orange</Problem>)}
      <Problem error={error} />
      <div className="bar">{error?.code === "repeat" ? <button type="button" className="btn btn-main" disabled={busy} onClick={() => save(true)}>Save it anyway</button> : <button className="btn btn-main" disabled={busy}>{busy ? "Saving" : "Add to stock"}</button>}</div>
      {adding !== null && <Dialog title="New supplier" onClose={() => setAdding(null)}><SupplierForm start={{ name: adding }} onSaved={(s) => (setSupplier(s), setAdding(null), setWho(""), router.refresh())} /></Dialog>}
    </form>
  );
}
