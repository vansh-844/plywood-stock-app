"use client";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { count } from "@/lib/labels";
import { inr, parseRupees } from "@/lib/money";
import type { EntryFacts } from "@/server/summary";
import { Field, Note, Problem } from "@/ui/bits";
import { call, useCall } from "@/ui/call";
import { Rupees } from "@/ui/fields";
import { Icon } from "@/ui/icons";
import { useDay } from "../day-state";
import { Summary, useScores, type Tabs } from "../summary";

const Step = ({ children }: { children: ReactNode }) => <span className="inline-flex size-[34px] shrink-0 items-center justify-center rounded-full bg-ink font-bold text-white">{children}</span>;

/** Two steps on one page: tick what is on the lists, count the cash. */
export function CloseForm({ now, tabs, drawer, startKnown, facts, back }: { now: boolean; tabs: Tabs; drawer: number; startKnown: boolean; facts: EntryFacts; back: string }) {
  const router = useRouter(), { day, forget } = useDay(), { busy, error, run } = useCall(), s = useScores(tabs);
  const [first, setFirst] = useState(""), [text, setText] = useState(""), [note, setNote] = useState(""), [leave, setLeave] = useState(false), [tried, setTried] = useState(false);
  const opening = startKnown ? 0 : parseRupees(first), should = drawer + (opening ?? 0), counted = text.trim() ? parseRupees(text) : null, diff = (counted ?? 0) - should;
  const rest = s.upi.left + s.bank.left, next = now ? "tomorrow" : "the next day", Next = now ? "Tomorrow" : "The next day";
  const need = s.cash.left ? "Check all the cash entries first" : rest && !leave ? `Check what is left, or leave it for ${next}` : opening === null ? "Write the cash that was in the drawer at the start" : counted === null ? "Count the cash first" : "";
  const close = () => run(async () => {
    setTried(true);
    if (need) return;
    try { await call("closeDay", { day, counted: counted!, openingCash: startKnown ? null : opening, leave: rest > 0 && leave, note }); } catch (e) {
      // Something came in while this page was open. Show the lists as they are now
      if ((e as { code?: string }).code === "changed") (forget(), router.refresh());
      throw e;
    }
    router.replace(back);
    router.refresh();
  });
  // Only the count is a form. The boxes that open from the lists have a form of their own
  return (
    <div className="flex flex-1 flex-col gap-5">
      <div className="grid items-start gap-7 md:grid-cols-[minmax(0,1fr)_320px] lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-9">
        <div className="space-y-3.5">
          <Summary now={now} tabs={tabs} closed={false} drawer={should} drawerKnown={startKnown} facts={facts} step={<Step>1</Step>} />
          {s.cash.left > 0 ? <Note>All cash entries must be checked before you close.</Note> : rest > 0 ? (
            <label className="panel flex cursor-pointer items-center gap-3"><input type="checkbox" checked={leave} onChange={(e) => setLeave(e.target.checked)} /><span><span className="name">Leave {count(rest, "entry")} for {next}</span><span className="hint block">For money that has not reached the bank yet</span></span></label>
          ) : <Note kind="good">Everything is checked</Note>}
        </div>
        <form id="count" aria-label="Count the cash" className="panel flex flex-col gap-3.5 md:sticky md:top-6" onSubmit={(e) => (e.preventDefault(), close())}>
          <div className="flex items-center gap-2.5"><Step>2</Step><h2>Count the cash</h2></div>
          {!startKnown && <Field label="Cash in the drawer at the start" hint="Asked only the first time"><Rupees value={first} placeholder="0" bad={tried && opening === null} onChange={(e) => setFirst(e.target.value)} /></Field>}
          <p className="flex items-baseline justify-between gap-3 font-medium">Should be there <strong className="text-[26px] leading-tight tracking-tight tabular-nums" data-testid="should">{inr(should)}</strong></p>
          <Field label="Cash you counted"><Rupees className="text-xl font-bold" value={text} placeholder="0" bad={(tried || !!text) && counted === null} onChange={(e) => setText(e.target.value)} /></Field>
          {counted !== null && opening !== null && (diff === 0 ? <Note kind="good" role="status">Exact</Note> : <>
            <Note role="status">{inr(Math.abs(diff))} {diff > 0 ? "more" : "less"} than expected. Look for an entry that was missed, or write why below.</Note>
            <Field label="Note"><input className="field" maxLength={300} value={note} placeholder="Like forgot to write petrol" onChange={(e) => setNote(e.target.value)} /></Field>
          </>)}
          {counted !== null && <p className="flex items-baseline justify-between gap-3 border-t border-edge pt-3 font-bold">{Next} opens with <strong className="text-[22px] leading-tight tabular-nums">{inr(counted)}</strong></p>}
        </form>
      </div>
      <div className="bar bar-stay flex-col md:flex-row-reverse md:items-center md:justify-end md:py-3">
        {error ? <Problem error={error} /> : tried && need && <p className="bad" role="alert">{need}</p>}
        <button form="count" className="btn btn-main" disabled={busy}><Icon name="lock" size={19} />{busy ? "Saving" : "Close the day"}</button>
      </div>
    </div>
  );
}
