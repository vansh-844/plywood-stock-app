"use client";
import { useState } from "react";
import { workOut, type DraftLine } from "@/lib/draft";
import { count, rateUnit, sizeText } from "@/lib/labels";
import { inr, parseQty } from "@/lib/money";
import type { Item } from "@/server/queries";
import { Field, Problem } from "@/ui/bits";
import { Dialog } from "@/ui/dialog";
import { Discount, Num, Rupees } from "@/ui/fields";

/** Size, count, price and discount of one line. Handles cut sizes and sizes made to order too. */
export function LineEditor({ item, start, isNew, onSave, onRemove, onClose }: {
  item: Item; start: DraftLine; isNew: boolean; onSave: (l: DraftLine) => void; onRemove: () => void; onClose: () => void;
}) {
  const [l, setL] = useState(start), [tried, setTried] = useState(false);
  const set = (more: Partial<DraftLine>) => setL({ ...l, ...more });
  const w = workOut({ requestId: "", customerId: null, buyer: { name: "", phone: "", address: "" }, atShop: false, lines: [l], discount: "", pct: false, pay: [], onCredit: false, note: "", copiedFrom: null, heldId: null, approvalId: null },
    new Map([[item.id, item]]), false).lines[0];
  const step = (by: number) => set({ qty: String(Math.max(1, (parseQty(l.qty) ?? 0) + by)) });
  const area = item.unit === "sqft", full = item.sizes.filter((s) => s.length);
  const many = `How many ${item.word === "kg" ? "kg" : count(2, item.word).slice(2)}`;
  return (
    <Dialog title={item.name} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), e.stopPropagation(), w.problem ? setTried(true) : onSave(l))}>
        {area && (
          <fieldset>
            <legend className="label">Size</legend>
            <div className="grid grid-cols-2 gap-2">
              {full.map((s) => (
                <button key={s.id} type="button" className="chip h-auto flex-col rounded-xl py-1.5" aria-pressed={!l.cut && l.stockItemId === s.id} onClick={() => set({ stockItemId: s.id, cut: false })}>
                  <span className="font-semibold">{sizeText(s, item.dimUnit)}</span><span className="text-[14px]">{s.qty > 0 ? `${s.qty} in stock` : "None in stock"}</span>
                </button>
              ))}
              <button type="button" className="chip h-auto rounded-xl" aria-pressed={l.cut} onClick={() => set({ cut: true })}>Other size</button>
            </div>
          </fieldset>
        )}
        {area && l.cut && (
          <div className="space-y-3 rounded-xl bg-page p-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label={`Length, ${item.dimUnit}`}><Num value={l.length} onChange={(e) => set({ length: e.target.value })} autoFocus /></Field>
              <Field label={`Width, ${item.dimUnit}`}><Num value={l.width} onChange={(e) => set({ width: e.target.value })} /></Field>
            </div>
            <Field label="Comes from">
              <select className="field" value={l.stockItemId ?? ""} onChange={(e) => set({ stockItemId: e.target.value || null, sheets: "" })}>
                {full.map((s) => <option key={s.id} value={s.id}>A full {item.word}, {sizeText(s, item.dimUnit)} ({s.qty} in stock)</option>)}
                <option value="">Made to order, not from stock</option>
              </select>
            </Field>
            {l.stockItemId && <Field label={`Full ${item.word}s used`} hint="This many leave the stock"><Num inputMode="numeric" value={l.sheets} placeholder={w.stockQty ? String(w.stockQty) : ""} onChange={(e) => set({ sheets: e.target.value })} /></Field>}
          </div>
        )}
        {/* Not one label around everything: tapping it would press the minus button */}
        <div>
          <span aria-hidden className="label">{many}</span>
          <span className="flex gap-2">
            <button type="button" className="btn w-14 text-2xl" onClick={() => step(-1)} aria-label="One less">−</button>
            <Num aria-label={many} className="text-center text-xl font-semibold" inputMode={item.allowFraction ? "decimal" : "numeric"} value={l.qty} onChange={(e) => set({ qty: e.target.value })} />
            <button type="button" className="btn w-14 text-2xl" onClick={() => step(1)} aria-label="One more">+</button>
          </span>
          {w.short && <span className="mt-1 block text-[15px] font-medium text-orange">{w.short}</span>}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={`Price per ${rateUnit(item.unit, item.word)}`}><Rupees value={l.rate} onChange={(e) => set({ rate: e.target.value })} /></Field>
          <div><span className="label">Discount</span><Discount label="Discount on this item" value={l.discount} pct={l.pct} onChange={set} /></div>
        </div>
        {tried && w.problem && <Problem>{w.problem}</Problem>}
        <p className="flex items-baseline justify-between rounded-xl bg-blue-light px-4 py-3" aria-live="polite">
          <span>{w.problem ? <span className="text-muted">{w.problem}</span> : [w.sizeText, w.detail].filter(Boolean).join(", ") || count(w.qty, item.word)}</span>
          <strong className="text-xl tabular-nums">{inr(w.net)}</strong>
        </p>
        <div className="flex gap-3">
          <button className="btn btn-main flex-1">{isNew ? "Add to bill" : "Done"}</button>
          {!isNew && <button type="button" className="btn btn-bad" onClick={onRemove}>Remove</button>}
        </div>
      </form>
    </Dialog>
  );
}
