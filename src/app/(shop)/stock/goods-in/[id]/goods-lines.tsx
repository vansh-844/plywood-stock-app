"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { count, sizeText } from "@/lib/labels";
import { parseRupees, toInput } from "@/lib/money";
import type { GoodsLine } from "@/server/queries";
import { Problem } from "@/ui/bits";
import { call, useCall } from "@/ui/call";
import { Rupees } from "@/ui/fields";
import { ReasonDialog } from "@/ui/people";

export function GoodsLines({ id, lines, owner, ok }: { id: string; lines: GoodsLine[]; owner: boolean; ok: boolean }) {
  const router = useRouter();
  const [cost, setCost] = useState<Record<string, string>>(() => Object.fromEntries(lines.map((l) => [l.id, l.cost === null ? "" : toInput(l.cost) || "0"])));
  const [saved, setSaved] = useState(false), [cancel, setCancel] = useState(false);
  const { busy, error, run } = useCall();
  const read = (t: string) => (t.trim() ? parseRupees(t) : null), bad = (t: string) => !!t.trim() && parseRupees(t) === null;
  const changed = lines.filter((l) => read(cost[l.id]) !== l.cost);
  return (
    <>
      <div className="list">
        {lines.map((l) => (
          <div key={l.id} className="row flex-wrap">
            <span className="min-w-44 flex-1"><span className="block font-medium">{[l.name, sizeText(l, l.dimUnit)].filter(Boolean).join(", ")}</span><span className="hint block">{count(l.qty, l.word)}</span></span>
            {owner && ok && <label className="w-40"><span className="hint">Cost per {l.word}</span><Rupees placeholder="Not entered" value={cost[l.id]} bad={bad(cost[l.id])} onChange={(e) => (setCost({ ...cost, [l.id]: e.target.value }), setSaved(false))} /></label>}
          </div>
        ))}
      </div>
      {saved && !changed.length && <p role="status" className="good">Cost saved</p>}
      <Problem error={error} />
      {owner && ok && <div className="flex flex-wrap gap-3">
        <button type="button" className="btn btn-main" disabled={busy || !changed.length || Object.values(cost).some(bad)} onClick={() => run(async () => (await call("saveCosts", { purchaseId: id, costs: changed.map((l) => ({ itemId: l.id, cost: read(cost[l.id]) })) }), setSaved(true), router.refresh()))}>{busy ? "Saving" : "Save cost"}</button>
        <button type="button" className="btn btn-bad" onClick={() => setCancel(true)}>Cancel this entry</button>
      </div>}
      {cancel && <ReasonDialog title="Cancel these goods?" button="Cancel the entry" reasons={["Entered twice", "Wrong items", "Sent back"]} onClose={() => setCancel(false)} note={<p>The counts are taken out of the stock again.</p>}
        onSave={async (reason) => (await call("cancelGoodsIn", { id, reason }), setCancel(false), router.refresh())} />}
    </>
  );
}
