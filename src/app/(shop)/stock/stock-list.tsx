"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Item, StockPart } from "@/server/queries";
import { Empty, Problem, SearchBox } from "@/ui/bits";
import { Below, useKept } from "@/ui/lazy";
import { Bones } from "@/ui/skeleton";
import { StockRow, StockRowBones } from "./stock-rows";

type Ask = { q: string; low: boolean; kind: string };
const same = (a: Ask, b: Ask) => a.q === b.q && a.low === b.low && a.kind === b.kind;

async function getPart(ask: Ask, from: number, signal: AbortSignal): Promise<StockPart> {
  const shop = document.querySelector<HTMLElement>("[data-shop]")?.dataset.shop ?? "";
  const res = await fetch(`/api/stock?${new URLSearchParams({ q: ask.q, low: ask.low ? "1" : "", kind: ask.kind, from: String(from) })}`, { headers: { "x-shop": shop }, signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]) });
  // Signed out, or another shop is open by now: this page is no longer right
  if (res.status === 401 || res.status === 409) location.assign(res.status === 401 ? "/sign-in" : "/");
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

/** `first` is the top of the list. The rest, and what is searched for, comes from the server a part at a time. */
export function StockList({ first, kinds, lowCount, startLow, owner }: { first: StockPart; kinds: string[]; lowCount: number; startLow: boolean; owner: boolean }) {
  const start: Ask = { q: "", low: startLow, kind: "" };
  const [text, setText] = useState(""), [ask, setAsk] = useState(start);
  /** What was fetched, and what for. Null: only `first` so far */
  const [got, setGot] = useState<(StockPart & { ask: Ask }) | null>(null);
  const [failed, setFailed] = useState(false), running = useRef<AbortController | null>(null), busy = useRef(false);
  const base = got && same(got.ask, ask) ? got : same(ask, start) ? { ...first, ask } : null;
  const shown = base ?? got ?? { ...first, ask: start }, waiting = !base;

  /** Gets one part, or as many as were shown before, up to `upTo` rows. */
  async function load(next: Ask, have: Item[], upTo = 0) {
    running.current?.abort();
    const mine = running.current = new AbortController();
    busy.current = true;
    setFailed(false);
    try {
      let rows = have, more = true;
      do {
        const part = await getPart(next, rows.length, mine.signal), known = new Set(rows.map((r) => r.id)), fresh = part.rows.filter((r) => !known.has(r.id));
        rows = [...rows, ...fresh];
        more = part.more && fresh.length > 0;
      } while (more && rows.length < upTo);
      if (!mine.signal.aborted) setGot({ rows, more, ask: next });
    } catch {
      if (!mine.signal.aborted) setFailed(true);
    }
    if (running.current === mine) busy.current = false;
  }
  // The page was read again because something changed: what was fetched is old too. It is swapped in place
  const read = useRef(first);
  useEffect(() => {
    if (read.current === first) return;
    read.current = first;
    if (got) setTimeout(() => load(ask, same(ask, start) ? first.rows : [], got.rows.length));
  });
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => (clearTimeout(typing.current), running.current?.abort()), []);
  function choose(more: Partial<Ask>, wait = 0) {
    const next = { ...ask, ...more };
    clearTimeout(typing.current);
    running.current?.abort();
    setAsk(next);
    setFailed(false);
    if (!same(next, start) && !(got && same(got.ask, next))) typing.current = setTimeout(() => load(next, []), wait);
  }
  useKept("stock", { ask, rows: shown.rows.length }, (was) => {
    if (same(was.ask, start) && was.rows <= first.rows.length) return;
    setText(was.ask.q);
    setAsk(was.ask);
    load(was.ask, same(was.ask, start) ? first.rows : [], was.rows);
  });

  const { q, low, kind } = ask;
  return (
    <>
      <SearchBox label="Item name, like 18 ply" value={text} onChange={(e) => (setText(e.target.value), choose({ q: e.target.value.trim() }, 200))} autoComplete="off" />
      <div className="-mx-[var(--side)] flex gap-2 overflow-x-auto px-[var(--side)] py-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0" role="group" aria-label="Show">
        <button type="button" className="chip shrink-0" aria-pressed={low} onClick={() => choose({ low: !low })}>Running low ({lowCount})</button>
        {kinds.map((k) => <button key={k} type="button" className="chip shrink-0" aria-pressed={kind === k} onClick={() => choose({ kind: kind === k ? "" : k })}>{k}</button>)}
      </div>
      {failed && waiting ? <Problem>The list could not be loaded. Check the internet. <button type="button" className="underline" onClick={() => load(ask, [])}>Try again</button></Problem> : waiting && !shown.rows.length ? <Bones now><StockRowBones n={6} /></Bones> : shown.rows.length ? (
        // While the answer is on its way the last list stays, paler, and cannot be pressed by mistake
        <div aria-busy={waiting} className={waiting ? "pointer-events-none opacity-45 transition-opacity delay-100" : ""}>
          <div className="list">{shown.rows.map((i) => <StockRow key={i.id} i={i} />)}</div>
          {!waiting && shown.more && (failed ? <div className="mt-4"><Problem>The rest could not be loaded. Check the internet. <button type="button" className="underline" onClick={() => load(ask, shown.rows)}>Try again</button></Problem></div>
            : <Below key={shown.rows.length} onSeen={() => { if (!busy.current) load(ask, shown.rows); }}><Bones now><StockRowBones n={3} /></Bones></Below>)}
        </div>
      ) : first.rows.length || startLow ? <Empty icon={low && !q && !kind ? "check" : "search"}>{low && !q && !kind ? "Nothing is running low" : "Nothing matches"}</Empty>
        : <Empty icon="stock" actions={owner && <><Link className="btn" href="/stock/new">Add one</Link><Link className="btn" href="/settings/import">Upload a sheet</Link></>}>{owner ? "No items yet" : "No items yet. The owner adds them."}</Empty>}
    </>
  );
}
