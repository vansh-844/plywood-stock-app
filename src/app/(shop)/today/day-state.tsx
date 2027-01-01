"use client";
import { createContext, use, useState, type ReactNode } from "react";
import type { Line, Tab } from "@/server/summary";
import { call, CallError } from "@/ui/call";
import { Icon } from "@/ui/icons";

type State = {
  day: string; tab: Tab; setTab: (t: Tab) => void; said: string; adding: boolean; setAdding: (on: boolean) => void; say: (tab: Tab, said: string) => void;
  isOn: (tab: Tab, l: Line) => boolean; toggle: (tab: Tab, l: Line) => void; /** Go by what the server says again */ forget: () => void; problem: CallError | null;
};
const Ctx = createContext<State | null>(null);
export const useDay = () => use(Ctx)!;

/** Ticks made in this browser. A tick shows at once, and stays when going to Close the day and back. */
const made = new Map<string, Record<string, boolean>>();

/** What the title, the summary and the closing page share: the open tab, the Add entry box, and the ticks. */
export function DayState({ day, children }: { day: string; children: ReactNode }) {
  const [tab, setTab] = useState<Tab>("cash"), [said, setSaid] = useState(""), [adding, setAdding] = useState(false), [ticks, setTicks] = useState(() => made.get(day) ?? {}), [problem, setProblem] = useState<CallError | null>(null);
  const keep = (key: string, on: boolean | null) => setTicks((t) => {
    const next = { ...t };
    if (on === null) delete next[key]; else next[key] = on;
    made.set(day, next);
    return next;
  });
  const isOn = (at: Tab, l: Line) => ticks[`${at} ${l.subject}`] ?? l.checked;
  const toggle = async (at: Tab, l: Line) => {
    const key = `${at} ${l.subject}`, on = !isOn(at, l);
    keep(key, on);
    setProblem(null);
    try { await call("tickEntry", { day, tab: at, subject: l.subject!, checked: on }); } catch (e) {
      keep(key, !on);
      setProblem(e instanceof CallError ? e : new CallError("The tick was not saved. Try again"));
    }
  };
  return <Ctx value={{ day, tab, setTab: (t) => (setTab(t), setSaid("")), said, adding, setAdding: (on) => (setAdding(on), on && setSaid("")), say: (t, s) => (setAdding(false), setTab(t), setSaid(s)), isOn, toggle, forget: () => (made.delete(day), setTicks({})), problem }}>{children}</Ctx>;
}

/** Not there once the day is closed. See .open-only */
export function AddEntryButton({ main }: { main?: boolean }) {
  const { setAdding } = useDay();
  return <button type="button" className={`btn open-only ${main ? "btn-main min-h-11" : "btn-big"}`} onClick={() => setAdding(true)}><Icon name="plus" size={19} />Add entry</button>;
}
