"use client";
import { useState } from "react";
import { num } from "@/lib/money";
import { change, changeText, nameOf, roughly, shortName, unitName, whole, type Step } from "@/lib/report";
import type { Trend } from "@/server/reports";
import { More } from "@/ui/bits";
import { Bars } from "@/ui/bars";

const STEP_WORD = { day: "the day before", month: "the month before", year: "the year before" };
/** What was looked at last, so new dates do not turn quantity back into amount */
let last: { what: "amount" | "quantity"; unit: string } = { what: "amount", unit: "" };
const keep = (more: Partial<typeof last>) => (last = { ...last, ...more });
/** Sales amount or quantity over time. Both are here already, so changing between them asks nothing from the server. */
export function OverTime({ data, by }: { data: Trend; by: Step }) {
  const [{ what, unit: asked }, setSeen] = useState(last), see = (more: Partial<typeof last>) => setSeen(keep(more));
  const { bars, units } = data, unit = units.includes(asked) ? asked : units[0] ?? "", isQty = what === "quantity";
  const of = (x: { amount: number; qty: Record<string, number> }) => (isQty ? x.qty[unit] ?? 0 : x.amount), words = (n: number) => (isQty ? `${num(n)} ${unitName(unit)}` : whole(n));
  const vs = (i: number) => (i > 0 && bars[i].whole && bars[i - 1].whole ? change(of(bars[i]), of(bars[i - 1])) : null);
  const total = of(data), pc = data.was && change(total, of(data.was));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="seg max-md:w-full md:w-72" role="group" aria-label="What to show">{(["amount", "quantity"] as const).map((w) => <button key={w} type="button" className="capitalize" aria-pressed={what === w} onClick={() => see({ what: w })}>{w}</button>)}</div>
        {isQty && units.length > 1 && <div className="flex flex-wrap gap-2" role="group" aria-label="Unit">{units.map((u) => <button key={u} type="button" className="chip" aria-pressed={unit === u} onClick={() => see({ unit: u })}>{unitName(u)}</button>)}</div>}
      </div>
      <div><span className="huge" data-testid="total">{words(total)}</span>
        <p className="hint mt-0.5">{pc !== null ? `${changeText(pc)} than the same number of days before`.replace("No change than", "No change from") : data.was ? "Nothing was sold in the same number of days before" : "Nothing to compare with yet"}</p></div>
      <Bars label={`${isQty ? `Quantity in ${unitName(unit)}` : "Sales amount"} for each ${by}. The same figures are in the list below.`} series={[{ name: isQty ? "Quantity" : "Amount", color: "green" }]}
        bars={bars.map((b) => ({ key: b.key, name: nameOf(b.key, by), short: shortName(b.key, by), values: [of(b)] }))} side={(n) => (isQty ? num(n) : roughly(n))}
        tell={(i) => <><strong>{nameOf(bars[i].key, by)}</strong>: {words(of(bars[i]))}{vs(i) !== null && <span className="text-muted">, {changeText(vs(i)!)} than {STEP_WORD[by]}</span>}</>} />
      <More title="The same as a list">
        <div className="max-h-[60dvh] overflow-y-auto" tabIndex={0} role="group" aria-label="Figures">
          <table className="table"><thead><tr><th scope="col" className="capitalize">{by}</th><th scope="col" className="num">{isQty ? unitName(unit) : "Amount"}</th><th scope="col" className="num">Change</th></tr></thead>
            <tbody>{bars.map((b, i) => <tr key={b.key}><td>{nameOf(b.key, by)}{!b.whole && <span className="hint"> (part)</span>}</td><td className="num font-semibold">{isQty ? num(of(b)) : whole(of(b))}</td><td className="num text-muted">{vs(i) !== null && changeText(vs(i)!)}</td></tr>).reverse()}</tbody></table>
        </div>
      </More>
    </div>
  );
}
