"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { roundUp } from "@/lib/report";

export type Series = { name: string; color: "green" | "orange" };
export type BarOf = { key: string; name: string; short: string; values: number[] };
const PAINT = { green: "bg-bar", orange: "bg-orange" };

/**
 * Bars over time, one or two for each day, month or year. Pointing at one, or tapping it, puts its figures in the line above,
 * where a thumb does not cover them. `side` words the numbers at the side, `tell` the line above. The same figures are always in a list below.
 */
export function Bars({ label, bars, series, side, tell }: { label: string; bars: BarOf[]; series: Series[]; side: (n: number) => string; tell: (i: number) => ReactNode }) {
  const [at, setAt] = useState<number | null>(null), box = useRef<HTMLDivElement>(null);
  // Many bars are wider than the screen. The newest are what people look for
  useEffect(() => { if (box.current) box.current.scrollLeft = box.current.scrollWidth; }, [bars.length]);
  const values = bars.flatMap((b) => b.values), top = roundUp(Math.max(0, ...values)), low = Math.min(0, ...values), foot = low < 0 ? roundUp(-low) : 0, all = top + foot;
  const y = (n: number) => `${((top - n) / all) * 100}%`, on = at !== null && at < bars.length ? at : null;
  const few = Math.ceil(bars.length / 5), many = Math.ceil(bars.length / 12);
  return (
    <figure>
      <div className="mb-2 flex min-h-12 flex-wrap items-center justify-between gap-x-5 gap-y-1">
        <div className="min-w-0 text-[15px]" aria-live="polite">{on === null ? <span className="text-muted">Point at a bar, or touch it, to see its figures</span> : tell(on)}</div>
        {series.length > 1 && <div className="flex gap-4 text-[14.5px] font-medium">{series.map((s) => <span key={s.name} className="flex items-center gap-1.5"><span aria-hidden className={`size-3 rounded-[4px] ${PAINT[s.color]}`} />{s.name}</span>)}</div>}
      </div>
      <div className="flex" role="img" aria-label={label}>
        <div aria-hidden className="relative mr-2 h-[210px] w-[62px] shrink-0 text-right text-[13px] text-muted tabular-nums">
          {[top, top / 2, 0, ...(foot / all > 0.1 ? [-foot] : [])].map((n) => <span key={n} className="absolute right-0 -translate-y-1/2 whitespace-nowrap" style={{ top: y(n) }}>{side(n)}</span>)}
        </div>
        <div ref={box} aria-hidden className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden" onPointerLeave={(e) => { if (e.pointerType === "mouse") setAt(null); }}>
          <div className="relative" style={{ minWidth: bars.length * (series.length > 1 ? 10 : 6) }}>
            <div className="relative h-[210px]">
              {[top, top / 2, ...(foot / all > 0.1 ? [-foot] : [])].map((n) => <span key={n} className="absolute inset-x-0 border-t border-line" style={{ top: y(n) }} />)}
              <div className="absolute inset-0 flex">
                {bars.map((b, i) => (
                  <div key={b.key} className={`relative flex min-w-0 flex-1 justify-center ${on === i ? "bg-soft" : ""}`} onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)}>
                    <div className="flex h-full w-[76%] justify-center gap-[2px]">{b.values.map((v, k) => <span key={k} className="relative h-full max-w-9 min-w-0 flex-1">{v !== 0 && <span className={`absolute inset-x-0 min-h-[2px] ${v > 0 ? "rounded-t-[4px]" : "rounded-b-[4px]"} ${PAINT[series[k].color]}`} style={{ top: y(Math.max(v, 0)), height: `${(Math.abs(v) / all) * 100}%` }} />}</span>)}</div>
                  </div>
                ))}
              </div>
              <span className="pointer-events-none absolute inset-x-0 border-t border-ink" style={{ top: y(0) }} />
            </div>
            <div className="relative h-6 text-[13px] text-muted">
              {bars.map((b, i) => (i % many === 0 || i % few === 0) && (
                <span key={b.key} className={`absolute top-1.5 -translate-x-1/2 whitespace-nowrap ${i % few ? "max-md:hidden" : ""} ${i % many ? "md:hidden" : ""} ${i === 0 && bars.length > 40 ? "translate-x-0!" : ""}`} style={{ left: `${((i + 0.5) / bars.length) * 100}%` }}>{b.short}</span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </figure>
  );
}
