"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { calcPurchase } from "@/lib/bill-math";
import { readGst, type DraftGst } from "@/lib/draft";
import { count, sizeText } from "@/lib/labels";
import { inr, parseRupees, rupees, toInput } from "@/lib/money";
import type { PurchaseHead, PurchaseLine } from "@/server/queries";
import { Note, Problem, Words } from "@/ui/bits";
import { call, useCall } from "@/ui/call";
import { GstBox, Rupees } from "@/ui/fields";
import { goodsIcon, Icon, Pic } from "@/ui/icons";
import { ReasonDialog } from "@/ui/people";

const GST = ["none", "percent", "amount"] as const;
type Tax = DraftGst & { mode: (typeof GST)[number] };

/** The items of a purchase. The owner fills in or changes rates and GST, until something was sent back. */
export function RatesForm({ p, owner }: { p: PurchaseHead & { lines: PurchaseLine[]; returns: unknown[] }; owner: boolean }) {
  const router = useRouter(), ok = p.status === "ok", { lines } = p;
  const mode = p.gstMode ?? "none", was: Tax = { mode, text: mode === "percent" ? toInput(p.gstBp!) : mode === "amount" ? toInput(p.gst!) : "" };
  const [cost, setCost] = useState<Record<string, string>>(() => Object.fromEntries(lines.map((l) => [l.id, l.cost === null ? "" : toInput(l.cost) || "0"]))), [tax, setTax] = useState(was);
  const [saved, setSaved] = useState(false), [cancel, setCancel] = useState(false), [tried, setTried] = useState(false);
  const { busy, error, run } = useCall();
  const open = owner && ok && !p.returns.length, accounts = p.total !== null;
  const read = (t: string) => (t.trim() ? parseRupees(t) : null), bad = (t: string) => !!t.trim() && parseRupees(t) === null;
  const goods = lines.map((l) => ({ qty: l.qty, cost: read(cost[l.id]) }));
  const { gst, problem } = readGst(tax, calcPurchase(goods, { mode: "none", value: 0 }).taxable), t = calcPurchase(goods, gst ?? { mode: "none", value: 0 });
  const changed = lines.filter((l) => read(cost[l.id]) !== l.cost), dirty = changed.length > 0 || tax.mode !== was.mode || tax.text !== was.text;
  const left = lines.some((l) => l.qty - l.back > 1e-9);
  return (
    <>
      <div className="list">
        {lines.map((l) => (
          <div key={l.id} className="row flex-wrap">
            <Pic name={goodsIcon(l.word)} /><Words className="min-w-44" name={[l.name, sizeText(l, l.dimUnit)].filter(Boolean).join(", ")} sub={[count(l.qty, l.word), owner && !open && l.cost !== null && `at ${inr(l.cost)}`].filter(Boolean).join(" ")} tags={l.back > 0 && <span className="tag tag-warn">{count(l.back, l.word)} sent back</span>} />
            {open && <label className="w-44 max-md:w-full max-md:pl-[55px]"><span className="mb-1 block text-[14px] font-medium text-muted">Rate per {l.word}</span><Rupees small className="min-h-12" placeholder="Not entered" value={cost[l.id]} bad={bad(cost[l.id])} onChange={(e) => (setCost({ ...cost, [l.id]: e.target.value }), setSaved(false))} /></label>}
          </div>
        ))}
      </div>
      {owner && accounts && (
        <dl className="panel totals">
          <dt>Items</dt><dd>{rupees(t.taxable, true)}</dd>
          {open && <div className="col-span-2 [--fill:white]"><GstBox modes={GST} value={tax} bad={tried && !!problem} onChange={(g) => (setTax(g), setSaved(false))} /></div>}
          {tax.mode !== "none" && <><dt>GST</dt><dd>{rupees(t.gst, true)}</dd></>}
          {t.roundOff !== 0 && <><dt className="text-muted">Rounding</dt><dd className="text-muted">{rupees(t.roundOff, true)}</dd></>}
          <dt className="sum">Total</dt><dd className="sum" data-testid="total">{inr(t.total)}</dd>
        </dl>
      )}
      {owner && !accounts && <p className="hint">This is from before the app kept supplier accounts, so it is not part of what the shop owes.</p>}
      {saved && !dirty && <Note kind="good" role="status">Rates saved</Note>}
      {tried && problem && <Problem>{problem}</Problem>}
      <Problem error={error} />
      {owner && ok && <div className="flex flex-wrap gap-2.5 max-md:flex-col">
        {open && <button type="button" className="btn btn-main" disabled={busy || !dirty || Object.values(cost).some(bad)} onClick={() => (setTried(true), !problem && run(async () => (await call("saveCosts", { purchaseId: p.id, costs: changed.map((l) => ({ itemId: l.id, cost: read(cost[l.id]) })), gst: { mode: tax.mode, value: gst!.value } }), setSaved(true), router.refresh())))}>{busy ? "Saving" : "Save rates"}</button>}
        {left && <Link className="btn btn-big" href={`/purchases/${p.id}/return`}><Icon name="ret" />Send items back</Link>}
        {open && <button type="button" className="btn btn-big btn-bad" onClick={() => setCancel(true)}>Cancel this purchase</button>}
      </div>}
      {cancel && <ReasonDialog title={`Cancel ${p.number ?? "this purchase"}?`} button="Cancel the purchase" reasons={["Entered twice", "Wrong items", "Wrong supplier"]} onClose={() => setCancel(false)} note={<p>The counts are taken out of the stock again{accounts && ", and the shop no longer owes for it"}.</p>}
        onSave={async (reason) => (await call("cancelPurchase", { id: p.id, reason }), setCancel(false), router.refresh())} />}
    </>
  );
}
