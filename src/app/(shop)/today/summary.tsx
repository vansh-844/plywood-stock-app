"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { inr } from "@/lib/money";
import type { EntryFacts, Line, Tab, TabList } from "@/server/summary";
import { Note, Problem } from "@/ui/bits";
import { call, useCall } from "@/ui/call";
import { Dialog } from "@/ui/dialog";
import { EntryBox } from "@/ui/entry";
import { Pic } from "@/ui/icons";
import { useDay } from "./day-state";

const NAMES: [Tab, string, string][] = [
  ["cash", "Cash", "Match these with the bills and the drawer."],
  ["upi", "UPI", "Tick each payment you see in the bank."],
  ["bank", "Bank", "Tick a transfer when you see it in the bank, and a cheque when it is in your hand. Touch a cheque when it goes to the bank or bounces."],
];
export type Tabs = Record<Tab, TabList>;
const boxes = (t: TabList) => [...t.lines, ...t.cross, ...t.earlier].filter((l) => l.subject);
/** How many lines of each tab have their tick, with the ticks made just now. */
export function useScores(tabs: Tabs) {
  const { isOn } = useDay();
  const one = (t: Tab) => { const l = boxes(tabs[t]), n = l.filter((x) => isOn(t, x)).length; return { n, of: l.length, left: l.length - n }; };
  const cash = one("cash"), upi = one("upi"), bank = one("bank");
  return { cash, upi, bank, n: cash.n + upi.n + bank.n, of: cash.of + upi.of + bank.of };
}

/** Everything that went through the drawer, UPI and the bank on one day, in three tabs, each line with a box to tick. */
export function Summary({ now, tabs, closed, drawer, drawerKnown, facts, step, end }: {
  /** It is today's */ now: boolean; tabs: Tabs; closed: boolean; drawer: number; drawerKnown: boolean; facts: EntryFacts;
  /** A number in front of the title, as the first thing to do */ step?: ReactNode;
  /** The last line of the cash tab */ end?: { label: string; amount: number };
}) {
  const { day, tab, setTab, said, adding, setAdding, say, problem } = useDay(), all = useScores(tabs), t = tabs[tab], done = all.n === all.of;
  const [open, setOpen] = useState<Line | null>(null);
  // Ticks of a closed day are fixed. A cheque goes to the bank today, not on a day gone by
  const touch = (l: Line) => (closed ? undefined : l.entry || (l.cheque && now) ? () => setOpen(l) : undefined);
  const shown = { tab, closed, touch };
  return (
    <section aria-label="Summary of the day" className="flex flex-col gap-3">
      <div>
        <div className="flex items-center justify-between gap-2.5"><span className="flex items-center gap-2.5">{step}<h2 className={step ? "md:text-[23px]" : "title"}>{now ? "Today’s summary" : "Summary of the day"}</h2></span>
          <span className={`tag text-[14px] ${done ? "tag-good" : "tag-warn"}`} role="status">{all.n} of {all.of} checked</span></div>
        {!closed && <p className="hint mt-0.5">Check all of it before closing the day.</p>}
      </div>
      {said && <Note kind="good" role="status">{said}</Note>}
      <Problem error={problem} />
      <div role="group" aria-label="Cash, UPI or bank" className="seg md:w-[540px] md:max-w-full">
        {NAMES.map(([k, name]) => <button key={k} type="button" className="min-h-[56px]! flex-col" aria-pressed={tab === k} onClick={() => setTab(k)}><span>{name}</span><small className={`text-[13px] font-medium ${all[k].left ? "text-muted" : "text-good-ink"}`}>{all[k].left ? `${all[k].n} of ${all[k].of}` : "All checked"}</small></button>)}
      </div>
      {!closed && <p className="hint">{NAMES.find(([k]) => k === tab)![2]}</p>}
      {t.lines.length ? (
        <table className="table table-fixed">
          <thead><tr>
            <th scope="col" className="w-11 md:w-[60px]"><span className="max-md:sr-only">Check</span></th><th scope="col" className="max-md:px-0!">Narration</th>
            <th scope="col" className="num w-[106px] max-md:pr-0! md:hidden">Amount</th><th scope="col" className="num w-[17%] max-md:hidden">In</th><th scope="col" className="num w-[17%] max-md:hidden">Out</th>
          </tr></thead>
          <Rows lines={t.lines} {...shown} />
          <tfoot className="font-bold tabular-nums">
            <tr className="md:hidden"><td /><th scope="row" className="px-0! font-bold! text-ink!">In</th><td className="num">{inr(t.in)}</td></tr>
            <tr className="md:hidden"><td /><th scope="row" className="px-0! font-bold! text-ink!">Out</th><td className="num text-orange">{inr(-t.out)}</td></tr>
            <tr className="max-md:hidden"><td /><th scope="row" className="text-[16px]! font-bold! text-ink!">Total</th><td className="num">{inr(t.in)}</td><td className="num">{inr(t.out)}</td></tr>
          </tfoot>
        </table>
      ) : <p className="py-4 font-medium text-muted">{tab === "upi" ? "No UPI payments on this day" : "Nothing through the bank on this day"}</p>}
      {end && tab === "cash" && <p className="panel flex items-baseline justify-between gap-3"><span className="font-bold">{end.label}</span><span className="text-[26px] leading-tight font-bold tracking-tight tabular-nums" data-testid="end">{inr(end.amount)}</span></p>}
      <More title="Cross entries" hint="Paid straight to our supplier. Not in our bank, and in no total above." lines={t.cross} {...shown} />
      <More title={t.earlier.every((l) => l.cheque) ? "Cheques from earlier days" : "From earlier days"} hint={`Not in the totals above. They were counted on ${t.earlier.every((l) => l.cheque) ? "the day we took them" : "their own day"}.`} lines={t.earlier} {...shown} />
      {open && (open.cheque ? <ChequeBox line={open} onClose={() => setOpen(null)} /> : <OneEntry line={open} tab={tab} onClose={() => setOpen(null)} />)}
      {adding && !closed && <EntryBox facts={facts} drawer={drawerKnown ? drawer : null} day={now ? null : day} onClose={() => setAdding(false)} onSaved={say} />}
    </section>
  );
}

type Shown = { tab: Tab; closed: boolean; touch: (l: Line) => (() => void) | undefined };
const More = ({ title, hint, lines, ...p }: Shown & { title: string; hint: string; lines: Line[] }) => lines.length > 0 && (
  <section aria-label={title} className="mt-2"><h2>{title}</h2><p className="hint mt-0.5">{hint}</p>
    <table className="table table-fixed"><thead className="sr-only"><tr><th scope="col">Check</th><th scope="col">Narration</th><th scope="col">Amount</th></tr></thead><Rows lines={lines} one {...p} /></table>
  </section>
);

/** `one`: a single column for the amount on a laptop too. */
function Rows({ lines, tab, closed, touch, one }: Shown & { lines: Line[]; one?: boolean }) {
  const { isOn, toggle } = useDay(), [fold, setFold] = useState(false);
  return (
    <tbody>
      {lines.map((l) => {
        const on = !!l.subject && isOn(tab, l), go = l.bills ? () => setFold(!fold) : touch(l), strike = l.off ? "text-muted line-through" : "";
        const words = <><span className={`name break-words max-md:text-[15.5px] ${l.off ? "text-muted" : ""}`}>{l.name}</span><span className="hint block max-md:text-[13.5px]">{l.bills ? `Touch to ${fold ? "hide" : "see"} the bills` : l.sub}</span></>;
        return [
          <tr key={l.id} className={on ? "bg-[#f2f8f4]" : ""}>
            <td className="w-11 py-1.5! md:w-[60px]">{l.subject && <label className="-ml-1 flex size-11 cursor-pointer items-center justify-center"><input type="checkbox" aria-label={`Checked: ${l.name}, ${l.sub || inr(l.amount)}`} checked={on} disabled={closed} onChange={() => toggle(tab, l)} /></label>}</td>
            <td className="max-md:px-0!"><span className="flex items-center gap-3"><span className="max-md:hidden"><Pic name={l.pic} size={38} /></span>
              {go ? <button type="button" className="min-h-11 min-w-0 text-left [&_.name]:underline [&_.name]:decoration-edge [&_.name]:underline-offset-4" aria-expanded={l.bills ? fold : undefined} onClick={go}>{words}</button> : <span className="min-w-0">{words}</span>}</span></td>
            <td className={`num w-[106px] font-semibold max-md:pr-0! ${one ? "md:w-[17%]" : "md:hidden"} ${strike || (l.amount < 0 ? "text-orange" : "")}`}>{inr(l.amount)}</td>
            {!one && <><td className={`num font-semibold max-md:hidden ${strike}`}>{l.amount > 0 && inr(l.amount)}</td><td className={`num font-semibold max-md:hidden ${strike}`}>{l.amount < 0 && inr(-l.amount)}</td></>}
          </tr>,
          ...(l.bills && fold ? l.bills.map((b) => (
            <tr key={b.id + b.amount}><td /><td className="max-md:pr-0! max-md:pl-2.5! md:pl-[61px]!"><Link href={`/bills/${b.id}`} prefetch={false} className="block hover:underline"><span className="block font-medium">Bill {b.number}</span><span className="hint block">{b.name}</span></Link></td>
              <td className="num max-md:pr-0! md:hidden">{inr(b.amount)}</td><td className="num max-md:hidden">{inr(b.amount)}</td><td className="max-md:hidden" /></tr>
          )) : []),
        ];
      })}
    </tbody>
  );
}

function OneEntry({ line, tab, onClose }: { line: Line; tab: Tab; onClose: () => void }) {
  const router = useRouter(), { say } = useDay(), { busy, error, run } = useCall();
  return (
    <Dialog title={line.name} onClose={onClose}>
      <div className="space-y-4">
        <div className="panel"><p className="huge">{inr(Math.abs(line.amount))}</p><p className="hint mt-1">{{ cash: "Cash drawer", upi: "UPI", bank: "Bank" }[tab]}. {line.sub}</p></div>
        <p className="hint">A cancelled entry stays in the list, crossed out. Then add the right one.</p>
        <Problem error={error} />
        <button type="button" className="btn btn-big btn-bad w-full" disabled={busy} onClick={() => run(async () => { await call("cancelEntry", { id: line.entry! }); onClose(); say(tab, `${line.name} is cancelled`); router.refresh(); })}>Cancel this entry</button>
      </div>
    </Dialog>
  );
}

/** A cheque we took goes to the bank, or bounces. */
function ChequeBox({ line, onClose }: { line: Line; onClose: () => void }) {
  const router = useRouter(), { say, forget } = useDay(), { busy, error, run } = useCall(), { id, number, who, at } = line.cheque!;
  const go = (work: () => Promise<unknown>, said: string) => run(async () => { await work(); onClose(); forget(); say("bank", said); router.refresh(); });
  return (
    <Dialog title={`Cheque ${number}`.trim()} onClose={onClose}>
      <div className="grid gap-3">
        <div className="panel"><p className="huge">{inr(line.amount)}</p><p className="hint mt-1">{who}. {line.sub}</p></div>
        {at === "hand" && <button type="button" className="opt" disabled={busy} onClick={() => go(() => call("moveCheque", { id, to: "bank" }), "The cheque went to the bank")}><span>Put in the bank</span><small>Tick it again when you see it in the bank</small></button>}
        <button type="button" className="opt" disabled={busy} onClick={() => go(() => call("cancelPayment", { id, reason: "Cheque bounced" }), "The cheque bounced")}><span className="text-orange">It bounced</span><small>{who} will owe {inr(line.amount)} again</small></button>
        <Problem error={error} />
        <button type="button" className="btn btn-big" disabled={busy} onClick={() => (at === "hand" ? onClose() : go(() => call("moveCheque", { id, to: "hand" }), "The cheque is still with us"))}>Still with us</button>
      </div>
    </Dialog>
  );
}
