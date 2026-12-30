"use client";
import { useEffect, useState } from "react";
import { showDay } from "@/lib/dates";
import { inr } from "@/lib/money";
import type { LastPrice } from "@/server/queries";

/** What the chosen party paid last, by item. Empty while it loads or without internet: it only helps, and never stops a bill. */
export function useLastPrices(customerId: string | null): Record<string, LastPrice> {
  const [got, setGot] = useState<{ id: string; prices: Record<string, LastPrice> } | null>(null);
  useEffect(() => {
    if (!customerId) return;
    let on = true;
    fetch(`/api/last-prices/${customerId}`).then((r) => (r.ok ? r.json() : {})).then((prices) => on && setGot({ id: customerId, prices })).catch(() => {});
    return () => { on = false; };
  }, [customerId]);
  return got && got.id === customerId ? got.prices : {};
}

/** Under an item: the price they paid last time, and a way to use it. Without `onUse` it only tells. */
export function LastPaid({ last, rate, today, onUse }: { last: LastPrice | undefined; rate: number; today: string; onUse?: () => void }) {
  if (!last) return null;
  const day = showDay(last.day, today);
  if (last.rate === rate) return <span className="hint block">Same price as last time, {day}</span>;
  return (
    <span className="hint block">Last time they paid {inr(last.rate)}, {day}
      {onUse && <> <button type="button" className="min-h-7 px-1 font-semibold text-ink underline underline-offset-[3px]" onClick={onUse}>Use {inr(last.rate)}</button></>}</span>
  );
}
