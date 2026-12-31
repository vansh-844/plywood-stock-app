"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { Item, StockPart } from "@/server/queries";
import { Combo } from "@/ui/combo";
import { goodsIcon, Icon, Pic } from "@/ui/icons";
import { link, MOST, type Shown } from "./ask";
import { get } from "./get";

/** Narrows the first report to some items. The server searches, because a shop can have thousands. */
export function ChooseItems({ shown, names }: { shown: Shown; names: { id: string; name: string }[] }) {
  const router = useRouter(), [text, setText] = useState(""), [found, setFound] = useState<{ q: string; rows: Item[]; failed?: boolean }>({ q: "", rows: [] });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined), running = useRef<AbortController | null>(null);
  useEffect(() => () => (clearTimeout(timer.current), running.current?.abort()), []);
  function type(t: string) {
    setText(t);
    clearTimeout(timer.current);
    running.current?.abort();
    const q = t.trim();
    if (q) timer.current = setTimeout(async () => {
      const mine = running.current = new AbortController();
      try { setFound({ q, rows: (await get<StockPart>(`/api/stock?${new URLSearchParams({ q })}`, mine.signal)).rows }); } catch { if (!mine.signal.aborted) setFound({ q, rows: [], failed: true }); }
    }, 200);
  }
  const q = text.trim(), rows = q ? found.rows.filter((i) => !shown.items.includes(i.id)).slice(0, 12) : [];
  const [busy, go] = useTransition(), set = (ids: string[]) => go(() => router.push(link(shown, { items: ids.join(",") }), { scroll: false }));
  return (
    <div className={`space-y-2 ${busy ? "animate-pulse" : ""}`} aria-busy={busy}>
      {names.length < MOST && <Combo label="Only some items" icon="search" text={text} onText={type} options={rows} keyOf={(i) => i.id} placeholder={names.length ? "Add another item" : "All items. Type a name to see only some"} onPick={(i) => (setText(""), set([...shown.items, i.id]))}
        empty={q ? (found.q !== q ? "Looking" : found.failed ? "Could not search. Check the internet" : "Nothing on the list matches") : undefined}
        render={(i) => <span className="flex items-center gap-3"><Pic name={goodsIcon(i.word)} /><span className="min-w-0 flex-1"><span className="name">{i.name}</span>{(i.brand || i.category) && <span className="hint block">{[i.brand, i.category].filter(Boolean).join(", ")}</span>}</span></span>} />}
      {names.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Items shown">
          {names.map((n) => <button key={n.id} type="button" className="chip h-auto max-w-full whitespace-normal!" aria-label={`Take out ${n.name}`} onClick={() => set(shown.items.filter((x) => x !== n.id))}>{n.name}<Icon name="x" size={16} weight={2.4} /></button>)}
          <button type="button" className="btn btn-ghost" onClick={() => set([])}>All items</button>
        </div>
      )}
    </div>
  );
}
