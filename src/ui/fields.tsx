"use client";
import type { ComponentProps } from "react";
import { METHOD_NAME, METHODS, type Method } from "@/lib/labels";
import { Icon } from "./icons";

/** A box for numbers. Text type, because number boxes change by accident when someone scrolls. */
export function Num({ bad, className, ...p }: ComponentProps<"input"> & { bad?: boolean }) {
  return <input inputMode="decimal" autoComplete="off" aria-invalid={bad || undefined} onFocus={(e) => e.target.select()} {...p} className={`field tabular-nums ${className ?? ""}`} />;
}

/** Rupees, with the sign inside the box. */
export function Rupees({ className, small, ...p }: ComponentProps<typeof Num> & { small?: boolean }) {
  return (
    <span className="relative block">
      <Num {...p} className={`${small ? "field-small pl-6" : "pl-8"} ${className ?? ""}`} />
      <span aria-hidden className={`pointer-events-none absolute inset-y-0 grid place-items-center font-semibold text-muted ${small ? "left-2.5" : "left-3.5"}`}>₹</span>
    </span>
  );
}

/** A discount in rupees or percent. */
export function Discount({ value, pct, onChange, label, bad, small, onKeyDown }: {
  value: string; pct: boolean; onChange: (v: { discount: string; pct: boolean }) => void; label: string; bad?: boolean; small?: boolean; onKeyDown?: ComponentProps<"input">["onKeyDown"];
}) {
  return (
    <span className="flex">
      <Num aria-label={label} bad={bad} value={value} placeholder="0" onKeyDown={onKeyDown} onChange={(e) => onChange({ discount: e.target.value, pct })} className={`min-w-0 rounded-r-none ${small ? "field-small" : ""}`} />
      <button type="button" onClick={() => onChange({ discount: value, pct: !pct })} aria-label={`${label} is in ${pct ? "percent" : "rupees"}. Change to ${pct ? "rupees" : "percent"}`}
        className="w-11 shrink-0 rounded-r-xl bg-soft2 font-bold hover:bg-edge">{pct ? "%" : "₹"}</button>
    </span>
  );
}

/** A count with minus and plus. `label` names the box, `item` the buttons when several stand under each other. */
export function Stepper({ label, item, small, onStep, ...p }: Omit<ComponentProps<typeof Num>, "aria-label"> & { label: string; item?: string; small?: boolean; onStep: (by: number) => void }) {
  const button = `inline-flex shrink-0 items-center justify-center rounded-[14px] bg-soft2 hover:bg-edge ${small ? "size-12" : "size-14"}`, of = item ? ` ${item}` : "";
  return (
    <span className="flex items-center gap-2">
      <button type="button" className={button} onClick={() => onStep(-1)} aria-label={`One less${of}`}><Icon name="minus" size={21} weight={2.1} /></button>
      <Num aria-label={label} {...p} className={`text-center font-bold ${small ? "w-[74px] min-h-12 px-1.5 text-lg" : "min-h-14 flex-1 text-[22px]"}`} />
      <button type="button" className={button} onClick={() => onStep(1)} aria-label={`One more${of}`}><Icon name="plus" size={21} weight={2.1} /></button>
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
