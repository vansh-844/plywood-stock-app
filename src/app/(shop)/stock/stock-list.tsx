"use client";
import Link from "next/link";
import { useState } from "react";
import { count, rateUnit, sizeText } from "@/lib/labels";
import { inr } from "@/lib/money";
import { find } from "@/lib/search";
import type { Item, Size } from "@/server/queries";
import { Empty, SearchBox } from "@/ui/bits";
import { goodsIcon, Pic } from "@/ui/icons";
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
      <SearchBox label="Item name, like 18 ply" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" />
      <div className="-mx-[var(--side)] flex gap-2 overflow-x-auto px-[var(--side)] py-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0" role="group" aria-label="Show">
        <button type="button" className="chip shrink-0" aria-pressed={low} onClick={() => setLow(!low)}>Running low ({lowCount})</button>
        {kinds.map((k) => <button key={k} type="button" className="chip shrink-0" aria-pressed={kind === k} onClick={() => setKind(kind === k ? "" : k)}>{k}</button>)}
        <Link className="chip shrink-0" href="/stock/goods-in">Goods received</Link>
      </div>
      {show.length ? (
        <div className="list">
          {show.map((i) => (
            <Link key={i.id} href={`/stock/${i.id}`} className="row flex-wrap items-start md:flex-nowrap md:items-center">
              <Pic name={goodsIcon(i.word)} />
              <span className="min-w-0 flex-1"><span className="name">{i.name}</span><span className="hint block">{[i.brand, i.grade].filter(Boolean).join(", ") || i.category}</span></span>
              <span className="flex flex-wrap gap-1.5 max-md:order-3 max-md:basis-full max-md:pl-[55px] md:flex-[1.4]">
                {i.sizes.map((s) => { const few = isLow(s) || s.qty <= 0; return (
                  <span key={s.id} className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-[9px] px-2.5 text-[14.5px] whitespace-nowrap ${few ? "bg-warn text-warn-ink" : "bg-soft"}`}>{s.length ? <span className={few ? "" : "text-muted"}>{sizeText(s, i.dimUnit)}</span> : ""}{" "}<b>{s.length ? s.qty : count(s.qty, i.word)}</b>{isLow(s) && <span className="font-semibold"> low</span>}</span>
                ); })}
              </span>
              <span className="num amount md:w-36">{inr(i.rate)}<span className="text-base font-medium text-muted"> / {rateUnit(i.unit, i.word)}</span></span>
            </Link>
          ))}
        </div>
      ) : items.length ? <Empty icon={low && !text && !kind ? "check" : "search"}>{low && !text && !kind ? "Nothing is running low" : "Nothing matches"}</Empty>
        : <Empty icon="stock" actions={owner && <><Link className="btn" href="/stock/new">Add one</Link><Link className="btn" href="/settings/import">Upload a sheet</Link></>}>{owner ? "No items yet" : "No items yet. The owner adds them."}</Empty>}
    </>
  );
}
