import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { fullDay, today as todayIs } from "@/lib/dates";
import { count } from "@/lib/labels";
import { change, changeText, lengthOf, MAX_DAYS, readRange, readStep, STEPS, whole as rs } from "@/lib/report";
import { read, signedIn } from "@/server/auth";
import { waitingApprovals } from "@/server/queries";
import { figures, itemNames, leftOut, trend } from "@/server/reports";
import { Empty, Head, Tile } from "@/ui/bits";
import { Chips } from "@/ui/listing";
import { OwnerTabs } from "../heads";
import { Approvals } from "../today/approvals";
import { link, MOST, type Shown } from "./ask";
import { ChooseItems } from "./choose-items";
import { Dates, Going } from "./dates";
import { OverTime } from "./over-time";
import { MoneyInOut, Owes, Profit, StockToActOn, TopItems, TopParties } from "./parts";
import { ReportBones } from "./report-bones";

export const metadata: Metadata = { title: "Reports" };
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Where the owner lands. The dates, retail or wholesale, and the choices of the first report are in the address. */
export default async function Page({ searchParams }: PageProps<"/reports">) {
  const p = await searchParams, today = todayIs(), range = readRange(p.from, p.to, today), type = p.type === "retail" || p.type === "wholesale" ? p.type : null;
  await signedIn({ owner: true });
  const step = STEPS.find((s) => s === p.by) ?? "", items = [...new Set(String(p.items ?? "").split(",").filter((i) => ID.test(i)))].slice(0, MOST);
  const shown: Shown = { ...range, chosen: !!(p.from || p.to), type, by: readStep(step, range), step, items };
  return (
    <>
      <Head title="Reports" />
      <OwnerTabs at="reports" />
      <Suspense><Waiting /></Suspense>
      <div className="flex flex-wrap items-center justify-between gap-3"><Dates shown={shown} today={today} /></div>
      <Chips label="Kind of sale" items={([["", "All"], ["retail", "Retail"], ["wholesale", "Wholesale"]] as const).map(([t, text]) => ({ href: link(shown, { type: t }), text, on: (type ?? "") === t }))} />
      {/* New dates start again with grey shapes. Another step or item keeps the page as it is until its figures are here */}
      <Suspense key={`${range.from} ${range.to} ${type}`} fallback={<ReportBones now />}><Report shown={shown} today={today} /></Suspense>
    </>
  );
}

async function Waiting() {
  const waiting = await read(waitingApprovals, { owner: true });
  return waiting.length > 0 && <Approvals waiting={waiting} />;
}

async function Report({ shown, today }: { shown: Shown; today: string }) {
  const { from, to, type, by, items } = shown, ask = { from, to, type, items: [] };
  const { whole, some, names, f, out } = await read(async (ctx) => {
    const whole = await trend(ctx, ask, by), names = await itemNames(ctx, items);
    return { whole, some: names.length ? await trend(ctx, { ...ask, items: names.map((n) => n.id) }, by) : whole, names, f: await figures(ctx, ask), out: await leftOut(ctx, ask) };
  }, { owner: true });
  const pc = whole.was && change(whole.amount, whole.was.amount), query = new URLSearchParams({ from, to, by, type: type ?? "" }).toString();
  const notes = [
    whole.first && whole.first > from && `The first ${type ?? ""} bill is from ${fullDay(whole.first)}.`.replace("  ", " "),
    `Sales are goods before GST, less returns. The bills came to ${rs(f.total)} with GST, freight and rounding.`,
    out.n > 0 && !type && `${count(out.n, "old total")} for doors, ${rs(out.total)} in all, ${out.n === 1 ? "is" : "are"} left out, because ${out.n === 1 ? "it is" : "they are"} dues brought in from the old software and not single sales.`,
  ].filter(Boolean).join(" ");
  return (
    <div className="page gap-7!">
      <div className="space-y-2.5">
        <div className="grid grid-cols-2 gap-2 md:gap-3 lg:grid-cols-4">
          <Tile label="Sales" value={rs(whole.amount)} note={pc !== null ? changeText(pc) : count(f.bills, "bill")} />
          <Tile label="Profit on goods" value={whole.known > 0 ? rs(whole.profit) : "Not known"} note={whole.known > 0 ? (whole.known < whole.amount ? "Where the rate is known" : "Before other costs") : "No purchase rates yet"} />
          <Tile label="Money received" value={rs(f.received)} note={type ? "Retail and wholesale" : `${rs(f.credit)} new credit`} />
          <Tile label="Owed to the shop" value={rs(f.owed)} note="As of today" />
        </div>
        <p className="hint">{notes}</p>
      </div>
      <section aria-label="Sales over time" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5"><h2 className="flex min-h-11 items-center">Sales over time</h2><nav aria-label="Group by" className="seg w-full md:w-60">{STEPS.map((s) => s === "day" && lengthOf(shown) > MAX_DAYS ? <span key={s} className="text-muted" title="Choose at most two years to see days">Day</span> : <Link key={s} href={link(shown, { by: s })} scroll={false} prefetch={false} className="capitalize" aria-current={by === s ? "page" : undefined}><Going>{s}</Going></Link>)}</nav></div>
        <ChooseItems shown={shown} names={names} />
        {some.bars.length && some.units.length ? <OverTime data={some} by={by} /> : <Empty icon="bill">{names.length ? "These items were not sold in these dates" : "Nothing was sold in these dates"}</Empty>}
      </section>
      <div className="grid items-start gap-x-10 gap-y-7 *:min-w-0 lg:grid-cols-2"><TopItems query={query} units={whole.units} /><TopParties query={query} /></div>
      <Profit query={query} by={by} bars={whole.bars} profit={whole.profit} known={whole.known} amount={whole.amount} />
      <div className="grid items-start gap-x-10 gap-y-7 *:min-w-0 lg:grid-cols-2"><MoneyInOut query={query} by={by} /><Owes /></div>
      <StockToActOn today={today} />
    </div>
  );
}
