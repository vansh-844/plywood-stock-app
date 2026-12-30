"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { count, sizeText } from "@/lib/labels";
import { parseRupees, toInput } from "@/lib/money";
import type { GoodsLine } from "@/server/queries";
import { Note, Problem, Words } from "@/ui/bits";
import { call, useCall } from "@/ui/call";
import { Rupees } from "@/ui/fields";
import { goodsIcon, Pic } from "@/ui/icons";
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
            <Pic name={goodsIcon(l.word)} /><Words className="min-w-44" name={[l.name, sizeText(l, l.dimUnit)].filter(Boolean).join(", ")} sub={count(l.qty, l.word)} />
            {owner && ok && <label className="w-44 max-md:w-full max-md:pl-[55px]"><span className="mb-1 block text-[14px] font-medium text-muted">Cost per {l.word}</span><Rupees small className="min-h-12" placeholder="Not entered" value={cost[l.id]} bad={bad(cost[l.id])} onChange={(e) => (setCost({ ...cost, [l.id]: e.target.value }), setSaved(false))} /></label>}
          </div>
        ))}
      </div>
      {saved && !changed.length && <Note kind="good" role="status">Cost saved</Note>}
      <Problem error={error} />
      {owner && ok && <div className="flex flex-wrap gap-2.5 max-md:flex-col">
        <button type="button" className="btn btn-main" disabled={busy || !changed.length || Object.values(cost).some(bad)} onClick={() => run(async () => (await call("saveCosts", { purchaseId: id, costs: changed.map((l) => ({ itemId: l.id, cost: read(cost[l.id]) })) }), setSaved(true), router.refresh()))}>{busy ? "Saving" : "Save cost"}</button>
        <button type="button" className="btn btn-big btn-bad" onClick={() => setCancel(true)}>Cancel this entry</button>
      </div>}
      {cancel && <ReasonDialog title="Cancel these goods?" button="Cancel the entry" reasons={["Entered twice", "Wrong items", "Sent back"]} onClose={() => setCancel(false)} note={<p>The counts are taken out of the stock again.</p>}
        onSave={async (reason) => (await call("cancelGoodsIn", { id, reason }), setCancel(false), router.refresh())} />}
    </>
  );
}
