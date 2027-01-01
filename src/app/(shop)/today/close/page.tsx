import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isDay, showDay, today as todayIs } from "@/lib/dates";
import { read } from "@/server/auth";
import { dayStart } from "@/server/drawer";
import { entryFacts, summary } from "@/server/summary";
import { Head } from "@/ui/bits";
import { AddEntryButton, DayState } from "../day-state";
import { CloseForm } from "./close-form";

export const metadata: Metadata = { title: "Close the day" };

/** Also opened with ?day= for a day that was never closed. */
export default async function Page({ searchParams }: PageProps<"/today/close">) {
  const asked = String((await searchParams).day ?? ""), today = todayIs(), day = isDay(asked) && asked <= today ? asked : today, back = day === today ? "/today" : `/today?day=${day}`;
  const d = await read(async (ctx) => { const begin = await dayStart(ctx, day); return { closed: !!begin.closing, ...(await summary(ctx, day, begin)), facts: await entryFacts(ctx) }; }, { owner: true });
  if (d.closed) redirect(back);
  return (
    <DayState key={day} day={day}>
      <Head title="Close the day" sub={showDay(day, "")} back={back}><AddEntryButton /></Head>
      <CloseForm now={day === today} tabs={d.tabs} drawer={d.drawer} startKnown={d.startKnown} facts={d.facts} back={back} />
    </DayState>
  );
}
