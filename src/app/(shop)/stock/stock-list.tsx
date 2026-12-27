"use client";
import Link from "next/link";
import { useState } from "react";
import { count, rateUnit, sizeText } from "@/lib/labels";
import { inr } from "@/lib/money";
import { find } from "@/lib/search";
import type { Item, Size } from "@/server/queries";
import { Empty } from "@/ui/bits";
import { itemWords } from "@/ui/items";

const isLow = (s: Size) => s.low !== null && s.qty <= s.low;

export function StockList({ items, startLow, owner }: { items: Item[]; startLow: boolean; owner: boolean }) {
  const [text, setText] = useState(""), [low, setLow] = useState(startLow), [kind, setKind] = useState("");
  const kinds = [...new Set(items.map((i) => i.category).filter(Boolean))];
  const lowCount = items.reduce((a, i) => a + i.sizes.filter(isLow).length, 0);
  let show = text.trim() ? find(text, items, (i) => `${itemWords(i)} ${i.sizes.map((s) => sizeText(s, i.dimUnit)).join(" ")}`, 200) : items;
  if (low) show = show.filter((i) => i.sizes.some(isLow));
  if (kind) show = show.filter((i) => i.category === kind);
  return (
    <>
      <label><span className="sr-only">Find an item</span><input className="field min-h-14 text-[18px]" type="search" placeholder="Item name, like 18 ply" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" /></label>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 md:flex-wrap" role="group" aria-label="Show">
        <button type="button" className="chip shrink-0" aria-pressed={low} onClick={() => setLow(!low)}>Running low ({lowCount})</button>
        {kinds.map((k) => <button key={k} type="button" className="chip shrink-0" aria-pressed={kind === k} onClick={() => setKind(kind === k ? "" : k)}>{k}</button>)}
        <Link className="chip shrink-0 text-blue" href="/stock/goods-in">Goods received</Link>
      </div>
      {show.length ? (
        <div className="list">
          {show.map((i) => (
            <Link key={i.id} href={`/stock/${i.id}`} className="row flex-wrap items-start md:flex-nowrap md:items-center">
              <span className="min-w-40 flex-1"><span className="block font-medium">{i.name}</span><span className="hint block">{[i.brand, i.grade].filter(Boolean).join(", ") || i.category}</span></span>
              <span className="flex flex-wrap gap-2 max-md:order-3 max-md:basis-full">
                {i.sizes.map((s) => <span key={s.id} className={`tag py-1 text-[15px] ${isLow(s) || s.qty <= 0 ? "tag-warn" : ""}`}>{s.length ? `${sizeText(s, i.dimUnit)}: ` : ""}{s.length ? s.qty : count(s.qty, i.word)}{isLow(s) && ", low"}</span>)}
              </span>
              <span className="num md:w-36">{inr(i.rate)}<span className="hint"> / {rateUnit(i.unit, i.word)}</span></span>
            </Link>
          ))}
        </div>
      ) : <Empty>{items.length ? (low && !text && !kind ? "Nothing is running low" : "Nothing matches") : owner ? <>No items yet. <Link className="link" href="/stock/new">Add one</Link>, or <Link className="link" href="/settings/import">upload a sheet</Link>.</> : "No items yet. The owner adds them."}</Empty>}
    </>
  );
}
