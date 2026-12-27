"use client";
import type { ComponentProps } from "react";
import { METHOD_NAME, METHODS, type Method } from "@/lib/labels";

/** A box for numbers. Text type, because number boxes change by accident when someone scrolls. */
export function Num({ bad, className, ...p }: ComponentProps<"input"> & { bad?: boolean }) {
  return <input inputMode="decimal" autoComplete="off" aria-invalid={bad || undefined} onFocus={(e) => e.target.select()} {...p} className={`field tabular-nums ${className ?? ""}`} />;
}

/** Rupees, with the sign inside the box. */
export function Rupees({ className, ...p }: ComponentProps<typeof Num>) {
  return (
    <span className="relative block">
      <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-muted">₹</span>
      <Num {...p} className={`pl-8 ${className ?? ""}`} />
    </span>
  );
}

/** A discount in rupees or percent. */
export function Discount({ value, pct, onChange, label, bad, onKeyDown }: {
  value: string; pct: boolean; onChange: (v: { discount: string; pct: boolean }) => void; label: string; bad?: boolean; onKeyDown?: ComponentProps<"input">["onKeyDown"];
}) {
  return (
    <span className="flex">
      <Num aria-label={label} bad={bad} value={value} placeholder="0" onKeyDown={onKeyDown} onChange={(e) => onChange({ discount: e.target.value, pct })} className="min-w-0 rounded-r-none" />
      <button type="button" onClick={() => onChange({ discount: value, pct: !pct })} aria-label={`${label} is in ${pct ? "percent" : "rupees"}. Change to ${pct ? "rupees" : "percent"}`}
        className="w-12 shrink-0 rounded-r-[10px] border border-l-0 border-edge bg-page font-semibold hover:bg-blue-light">{pct ? "%" : "₹"}</button>
    </span>
  );
}

export function Methods({ value, onPick, label = "Paid by" }: { value: Method | null; onPick: (m: Method) => void; label?: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {METHODS.map((m) => <button key={m} type="button" className="chip" aria-pressed={value === m} onClick={() => onPick(m)}>{METHOD_NAME[m]}</button>)}
    </div>
  );
}

/** While typing an amount, one letter picks how it was paid. */
export const METHOD_KEYS: Record<string, Method> = { c: "cash", u: "upi", b: "bank", q: "cheque" };
export function methodKey(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }): Method | undefined {
  return e.ctrlKey || e.metaKey || e.altKey ? undefined : METHOD_KEYS[e.key.toLowerCase()];
}
