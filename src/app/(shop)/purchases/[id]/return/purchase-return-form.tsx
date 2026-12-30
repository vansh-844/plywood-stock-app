"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { calcPurchase, returnShare, toRupee } from "@/lib/bill-math";
import { count, sizeText, type Method } from "@/lib/labels";
import { inr, parseQty } from "@/lib/money";
import type { PurchaseHead, PurchaseLine } from "@/server/queries";
import { Field, Finish, Head, Problem, Words } from "@/ui/bits";
import { call, newId, useCall } from "@/ui/call";
import { Methods, Stepper } from "@/ui/fields";
import { goodsIcon, Pic } from "@/ui/icons";

export function PurchaseReturnForm({ p }: { p: PurchaseHead & { lines: PurchaseLine[]; returns: { total: number | null }[] } }) {
  const router = useRouter();
  const [requestId] = useState(newId);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [settle, setSettle] = useState<"balance" | "refund">("balance"), [method, setMethod] = useState<Method>("cash"), [reason, setReason] = useState("");
  const [done, setDone] = useState<{ id: string; number: string; total: number } | null>(null);
  const { busy, error, setError, run } = useCall();

  const mode = p.gstMode ?? "none", all = calcPurchase(p.lines, { mode, value: mode === "amount" ? p.gst! : (p.gstBp ?? 0) }), given = p.returns.reduce((a, r) => a + (r.total ?? 0), 0);
  const lines = p.lines.map((l, n) => {
    const text = qty[l.id] ?? "", q = text.trim() ? parseQty(text) : 0, open = Math.round((l.qty - l.back) * 1000) / 1000, max = Math.max(0, Math.min(open, l.here));
    const bad = q === null || q > max || (!l.allowFraction && !Number.isInteger(q)) ? (max < open ? `Only ${count(max, l.word)} in stock` : `At most ${count(max, l.word)}`) : "";
    const value = bad || !q ? 0 : returnShare(all.lines[n].taxable, l.qty, l.back, q) + returnShare(all.lines[n].gst, l.qty, l.back, q);
    return { l, text, n: q ?? 0, max, open, bad, value };
  }).filter((x) => x.open > 0);
  const back = lines.filter((x) => x.n > 0), whole = lines.every((x) => x.n === x.open);
  const total = whole ? all.total - given : Math.min(toRupee(lines.reduce((a, x) => a + x.value, 0)), all.total - given);

  if (done)
    return (
      <Finish title={`Purchase return ${done.number} is saved`} amount={inr(done.total)} sub={settle === "refund" ? `Received from ${p.supplier}` : `Taken off what the shop owes ${p.supplier}`}>
        <div className="grid grid-cols-2 gap-2.5"><Link className="btn btn-big" href={`/purchase-returns/${done.id}`}>Open the return</Link><Link className="btn btn-big" href={`/purchases/${p.id}`}>Open the purchase</Link></div>
      </Finish>
    );
  return (
    <form className="page max-w-[720px]"
      onSubmit={(e) => (e.preventDefault(), run(async () => {
        setDone(await call("returnPurchase", { requestId, purchaseId: p.id, items: back.map((x) => ({ itemId: x.l.id, qty: x.n })), settle, method, reason }));
        router.refresh();
      }))}>
      <Head title="Send items back" sub={[p.number && `Purchase ${p.number}`, p.supplier].filter(Boolean).join(", ")} back={`/purchases/${p.id}`} />
      <button type="button" className="btn self-start" onClick={() => setQty(Object.fromEntries(lines.map((x) => [x.l.id, x.l.cost === null || !x.max ? "" : String(x.max)])))}>Everything goes back</button>
      <div className="list">
        {lines.map(({ l, text, max, open, bad }) => (
          <div key={l.id} className="row flex-wrap">
            <Pic name={goodsIcon(l.word)} />
            <Words className="min-w-44" name={[l.name, sizeText(l, l.dimUnit)].filter(Boolean).join(", ")} sub={`${count(open, l.word)} can go back, ${count(l.here, l.word)} in stock`} bad={l.cost === null ? "Enter its rate on the purchase first" : bad} />
            {l.cost !== null && <span className="max-md:ml-auto">
              <Stepper small item={l.name} label={`How many ${l.name} go back`} placeholder="0" value={text} bad={!!bad} onChange={(e) => (setQty({ ...qty, [l.id]: e.target.value }), setError(null))}
                onStep={(by) => setQty({ ...qty, [l.id]: by < 0 ? String(Math.max(0, (parseQty(text) ?? 0) - 1) || "") : String(Math.min(max, (parseQty(text) ?? 0) + 1)) })} />
            </span>}
          </div>
        ))}
      </div>
      <fieldset><legend className="mb-2 text-[17px] font-bold">What about the money?</legend>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="opt" aria-pressed={settle === "balance"} onClick={() => setSettle("balance")}>Take off what the shop owes</button>
          <button type="button" className="opt" aria-pressed={settle === "refund"} onClick={() => setSettle("refund")}>They gave the money back</button>
        </div>
        {settle === "refund" && <div className="mt-2.5"><Methods label="Given back by" value={method} onPick={setMethod} /></div>}
      </fieldset>
      <Field label="Remarks"><input className="field" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="Why it goes back, if useful" /></Field>
      <Problem error={error} />
      <div className="bar"><button className="btn btn-main" disabled={busy || !back.length || lines.some((x) => x.bad)}>{busy ? "Saving" : back.length ? `Save return, ${inr(total)}` : "Choose what goes back"}</button></div>
    </form>
  );
}
