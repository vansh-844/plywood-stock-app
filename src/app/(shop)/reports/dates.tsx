"use client";
import { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { addDays, fullDay, isDay } from "@/lib/dates";
import { Field, Problem } from "@/ui/bits";
import { Dialog } from "@/ui/dialog";
import { Icon } from "@/ui/icons";
import { link, type Shown } from "./ask";

/** Inside a link: the words pulse while the answer is on its way. */
export const Going = ({ children }: { children: ReactNode }) => <span className={useLinkStatus().pending ? "animate-pulse" : ""}>{children}</span>;

/** The dates of the reports, with the usual choices one tap away. */
export function Dates({ shown, today }: { shown: Shown; today: string }) {
  const router = useRouter(), [open, setOpen] = useState(false), [from, setFrom] = useState(""), [to, setTo] = useState("");
  const month = `${today.slice(0, 7)}-01`, last = addDays(month, -1), y = Number(today.slice(0, 4)), april = `${today.slice(5) >= "04-01" ? y : y - 1}-04-01`;
  const go = (f: string, t: string) => (setOpen(false), router.push(link(shown, { from: f, to: t, by: "" })));
  const quick: [string, string, string][] = [["One year to today", "", ""], ["This month", month, today], ["Last month", `${last.slice(0, 7)}-01`, last], ["Since April", april, today], ["April to March before", `${Number(april.slice(0, 4)) - 1}-04-01`, addDays(april, -1)]];
  const right = isDay(from) && isDay(to), turned = right && from > to;
  return (
    <>
      <div className="min-w-0"><p className="text-xl font-bold" data-testid="range">{fullDay(shown.from)} to {fullDay(shown.to)}</p></div>
      <button type="button" className="btn" onClick={() => (setFrom(shown.from), setTo(shown.to), setOpen(true))}><Icon name="cal" size={19} />Change dates</button>
      {open && (
        <Dialog title="Dates of the reports" onClose={() => setOpen(false)}>
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 [--fill:var(--color-soft)]">{quick.map(([name, f, t]) => <button key={name} type="button" className="chip" onClick={() => go(f, t)}>{name}</button>)}</div>
            <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), go(from, to))}>
              <div className="grid grid-cols-2 gap-3">
                <Field label="From"><input className="field" type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} /></Field>
                <Field label="To"><input className="field" type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} /></Field>
              </div>
              {turned && <Problem>The first date is after the last one</Problem>}
              <button className="btn btn-main w-full" disabled={!right || turned}>Show these dates</button>
            </form>
          </div>
        </Dialog>
      )}
    </>
  );
}
