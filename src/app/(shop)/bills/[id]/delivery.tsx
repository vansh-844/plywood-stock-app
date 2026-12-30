"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { fullDay } from "@/lib/dates";
import type { DraftDelivery } from "@/lib/draft";
import { phoneText } from "@/lib/labels";
import type { Driver } from "@/server/queries";
import { H2, Problem } from "@/ui/bits";
import { call, useCall } from "@/ui/call";
import { DeliveryFields } from "@/ui/delivery";
import { Dialog } from "@/ui/dialog";

/** When, where and by whom the goods go. Can be filled in or changed any time after the bill is saved. */
export function Delivery({ billId, start, name, phone, drivers, ok }: { billId: string; start: DraftDelivery; name: string; phone: string; drivers: Driver[]; ok: boolean }) {
  const router = useRouter();
  const [v, setV] = useState<DraftDelivery | null>(null);
  const { busy, error, run } = useCall();
  const facts = [start.date && ["Date", fullDay(start.date)], start.at && ["At", start.at], name && ["Driver", [name, phoneText(phone)].filter(Boolean).join(", ")], start.vehicle && ["Vehicle", start.vehicle]].filter((x) => !!x) as [string, string][];
  if (!ok && !facts.length) return null;
  return (
    <section aria-label="Delivery">
      <H2 right={ok && <button type="button" className="btn" onClick={() => setV(start)}>{facts.length ? "Change" : "Add"}</button>}>Delivery</H2>
      {facts.length ? <dl className="tray mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5">{facts.map(([k, t]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="font-semibold break-words">{t}</dd></div>)}</dl> : <p className="hint">No date or driver yet</p>}
      {v && (
        <Dialog title="Delivery" onClose={() => setV(null)}>
          <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), run(async () => {
            await call("saveDelivery", { billId, delivery: { date: v.date || null, at: v.at, driverId: v.driverId, vehicle: v.vehicle } });
            setV(null);
            router.refresh();
          }))}>
            <DeliveryFields value={v} onChange={setV} drivers={drivers} />
            <Problem error={error} />
            <button className="btn btn-main w-full" disabled={busy}>{busy ? "Saving" : "Save delivery"}</button>
          </form>
        </Dialog>
      )}
    </section>
  );
}
