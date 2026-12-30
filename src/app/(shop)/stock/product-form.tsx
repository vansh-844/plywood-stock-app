"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { GST_RATES, PIECE_UNITS } from "@/lib/gst";
import { sizeText } from "@/lib/labels";
import { inr, num, parseQty, parseRupees, toInput } from "@/lib/money";
import type { Item } from "@/server/queries";
import { Field, More, Problem } from "@/ui/bits";
import { call, newId, useCall } from "@/ui/call";
import { Num, Rupees } from "@/ui/fields";

type Row = { key: string; id: string | null; length: string; width: string; low: string; opening: string; qty?: number };
const COMMON = { ft: [[8, 4], [7, 4], [6, 4], [8, 3], [7, 3], [6, 3]], in: [[84, 36], [84, 32], [81, 36], [80, 32], [78, 30], [78, 27]] } as const;

export function ProductForm({ item, words }: { item?: Omit<Item, "sizes"> & { sizes: Item["sizes"]; thicknessMm: number | null; uqc: string }; words: { categories: string[]; brands: string[]; grades: string[] } }) {
  const router = useRouter();
  const row = (more: Partial<Row> = {}): Row => ({ key: newId(), id: null, length: "", width: "", low: "", opening: "", ...more });
  const [v, setV] = useState({
    name: item?.name ?? "", category: item?.category ?? "", brand: item?.brand ?? "", grade: item?.grade ?? "", thickness: item?.thicknessMm ? String(item.thicknessMm) : "",
    unit: item?.unit ?? "sqft", dimUnit: item?.dimUnit ?? "ft", word: item?.word ?? "sheet", rate: item ? toInput(item.rate) : "", gstBp: item?.gstBp ?? 1800, hsn: item?.hsn ?? "",
  });
  const [sizes, setSizes] = useState<Row[]>(() => item?.sizes.map((s) => row({ key: s.id, id: s.id, length: s.length ? num(s.length) : "", width: s.width ? num(s.width) : "", low: s.low === null ? "" : String(s.low), qty: s.qty })) ?? [row()]);
  const { busy, error, setError, run } = useCall();
  const set = (more: Partial<typeof v>) => (setV({ ...v, ...more }), setError(null));
  const setSize = (key: string, more: Partial<Row>) => (setSizes(sizes.map((s) => (s.key === key ? { ...s, ...more } : s))), setError(null));
  const area = v.unit === "sqft", piece = PIECE_UNITS.find((u) => u.word === v.word) ?? { word: v.word, uqc: item?.uqc ?? "NOS", fraction: item?.allowFraction ?? false };
  const rows = area ? sizes : sizes.slice(0, 1), opt = (t: string) => (t.trim() ? parseQty(t) : 0), rate = parseRupees(v.rate);
  const bad = rate === null ? "Enter the price" : rows.some((s) => opt(s.low) === null || opt(s.opening) === null) ? "Check the counts" : area && rows.some((s) => !parseQty(s.length) || !parseQty(s.width)) ? "Enter the length and width of every size" : v.thickness && !parseQty(v.thickness) ? "Check the thickness" : "";
  const [tried, setTried] = useState(false);
  const save = () => run(async () => {
    setTried(true);
    if (bad) return;
    const { id } = await call("saveProduct", {
      id: item?.id ?? null, name: v.name, category: v.category, brand: v.brand, grade: v.grade, thicknessMm: v.thickness ? parseQty(v.thickness) : null, unit: v.unit, dimUnit: area ? v.dimUnit : null,
      word: area ? v.word : piece.word, uqc: area ? "NOS" : piece.uqc, allowFraction: !area && piece.fraction, rate: rate!, gstBp: v.gstBp, hsn: v.hsn,
      sizes: rows.map((s) => ({ id: s.id, length: area ? parseQty(s.length) : null, width: area ? parseQty(s.width) : null, lowLevel: s.low.trim() ? parseQty(s.low) : null, opening: opt(s.opening)! })),
    });
    router.replace(`/stock/${id}`);
    router.refresh();
  });
  const list = (id: string, xs: string[]) => <datalist id={id}>{xs.map((x) => <option key={x} value={x} />)}</datalist>;
  return (
    <form className="page" onSubmit={(e) => (e.preventDefault(), save())}>
      {!item && (
        <fieldset><legend className="label">How is it sold?</legend>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="opt min-h-16" aria-pressed={area} onClick={() => set({ unit: "sqft", word: "sheet" })}><span>By square foot</span><small>Ply, laminate, doors</small></button>
            <button type="button" className="opt min-h-16" aria-pressed={!area} onClick={() => set({ unit: "each", word: "piece" })}><span>By piece, box or kg</span><small>Hinges, nails, glue</small></button>
          </div>
        </fieldset>
      )}
      <Field label="Name" hint={area ? "Put the thickness in the name, like BWP ply 18 mm" : "Put the size in the name, like SS hinge 4 inch"}><input className="field" required maxLength={120} value={v.name} onChange={(e) => set({ name: e.target.value })} autoFocus={!item} autoComplete="off" /></Field>
      {!item && <div className={`grid gap-3 ${area ? "grid-cols-2" : ""}`}>
        {area ? <>
          <Field label="Counted as"><select className="field" value={v.word} onChange={(e) => set({ word: e.target.value, dimUnit: e.target.value === "door" ? "in" : "ft" })}><option value="sheet">Sheets</option><option value="door">Doors</option><option value="piece">Pieces</option></select></Field>
          <Field label="Sizes are in"><select className="field" value={v.dimUnit} onChange={(e) => set({ dimUnit: e.target.value as "ft" })}><option value="ft">Feet</option><option value="in">Inches</option></select></Field>
        </> : <Field label="Counted in"><select className="field" value={v.word} onChange={(e) => set({ word: e.target.value })}>{PIECE_UNITS.map((u) => <option key={u.word}>{u.word}</option>)}</select></Field>}
      </div>}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={`Price per ${area ? "sq ft" : v.word}`} hint="Before GST" error={tried && rate === null ? "Enter the price" : undefined}><Rupees value={v.rate} bad={tried && rate === null} onChange={(e) => set({ rate: e.target.value })} /></Field>
        <Field label="GST"><select className="field" value={v.gstBp} onChange={(e) => set({ gstBp: Number(e.target.value) })}>{GST_RATES.map((g) => <option key={g} value={g}>{g / 100}%</option>)}</select></Field>
        <Field label="HSN code" hint="Your accountant knows it"><input className="field" inputMode="numeric" maxLength={8} value={v.hsn} onChange={(e) => set({ hsn: e.target.value.replace(/\D/g, "") })} /></Field>
      </div>
      <fieldset className="space-y-2.5">
        <legend className="mb-2.5 text-xl font-bold tracking-tight">{area ? "Sizes and stock" : "Stock"}</legend>
        {rows.map((s) => (
          <div key={s.key} className="panel grid grid-cols-2 items-end gap-2.5 p-3.5 sm:grid-cols-4">
            {area && (s.id ? <p className="self-center text-[17px] font-bold">{sizeText({ length: parseQty(s.length), width: parseQty(s.width) }, v.dimUnit)}</p> : <>
              <Field label={`Length, ${v.dimUnit}`}><Num value={s.length} onChange={(e) => setSize(s.key, { length: e.target.value })} /></Field>
              <Field label={`Width, ${v.dimUnit}`}><Num value={s.width} onChange={(e) => setSize(s.key, { width: e.target.value })} /></Field>
            </>)}
            {s.id ? <p className="self-center text-muted">{s.qty} in stock now</p> : <Field label="In stock now"><Num placeholder="0" value={s.opening} onChange={(e) => setSize(s.key, { opening: e.target.value })} /></Field>}
            <Field label="Low when at"><Num placeholder="Never" value={s.low} onChange={(e) => setSize(s.key, { low: e.target.value })} /></Field>
            {area && rows.length > 1 && <button type="button" className={`btn btn-white justify-self-start ${s.id ? "min-h-[52px]" : ""}`} onClick={() => setSizes(sizes.filter((x) => x.key !== s.key))}>Remove</button>}
          </div>
        ))}
        {area && <div className="flex flex-wrap gap-2">
          {COMMON[v.dimUnit].filter(([l, w]) => !sizes.some((s) => +s.length === l && +s.width === w)).map(([l, w]) => (
            <button key={`${l}x${w}`} type="button" className="chip" onClick={() => setSizes([...sizes.filter((s) => s.id || s.length || s.width || s.opening), row({ length: String(l), width: String(w) })])}>+ {l}×{w}</button>
          ))}
          <button type="button" className="chip" onClick={() => setSizes([...sizes, row()])}>+ Another size</button>
        </div>}
      </fieldset>
      <More title="Type, brand and grade, to find it faster" open={!!item}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type"><input className="field" list="w-cat" maxLength={40} placeholder="Plywood, Doors, Hardware" value={v.category} onChange={(e) => set({ category: e.target.value })} />{list("w-cat", words.categories)}</Field>
          <Field label="Brand"><input className="field" list="w-brand" maxLength={40} value={v.brand} onChange={(e) => set({ brand: e.target.value })} />{list("w-brand", words.brands)}</Field>
          <Field label="Grade"><input className="field" list="w-grade" maxLength={40} placeholder="BWP, MR" value={v.grade} onChange={(e) => set({ grade: e.target.value })} />{list("w-grade", words.grades)}</Field>
          <Field label="Thickness, mm"><Num value={v.thickness} onChange={(e) => set({ thickness: e.target.value })} /></Field>
        </div>
      </More>
      {item && rate !== null && rate !== item.rate && <p className="hint text-[15px]">Price changes from {inr(item.rate)} to {inr(rate)}. Old bills stay as they are.</p>}
      {tried && bad && <Problem>{bad}</Problem>}
      <Problem error={error} />
      <div className="bar"><button className="btn btn-main" disabled={busy || !v.name.trim()}>{busy ? "Saving" : "Save item"}</button></div>
    </form>
  );
}
