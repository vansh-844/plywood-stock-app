import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { addDays, isDay, showDay, showTime, today as todayIs } from "@/lib/dates";
import { count } from "@/lib/labels";
import { inr } from "@/lib/money";
import { read, signedIn } from "@/server/auth";
import * as q from "@/server/queries";
import { entryFacts } from "@/server/summary";
import { Head, Note, Tile } from "@/ui/bits";
import { Icon, Pic, type IconName } from "@/ui/icons";
import { OwnerTabs } from "../heads";
import { Approvals } from "./approvals";
import { DayBones } from "./day-bones";
import { AddEntryButton, DayState } from "./day-state";
import { Summary } from "./summary";

export const metadata: Metadata = { title: "Today" };

export default async function Page({ searchParams }: PageProps<"/today">) {
  const p = await searchParams, today = todayIs(), asked = String(p.day ?? ""), day = isDay(asked) && asked <= today ? asked : today, now = day === today;
  await signedIn({ owner: true });
  return (
    <DayState key={day} day={day}>
      <Head title={now ? "Today" : showDay(day, today)} sub={now ? showDay(day, "") : undefined}>
        <Link className="btn" href={`/today?day=${addDays(day, -1)}`}><Icon name="back" size={19} />Day before</Link>
        {!now && <Link className="btn" href={`/today?day=${addDays(day, 1)}`}>Next day<Icon name="next" size={18} weight={2.2} /></Link>}
        <AddEntryButton main />
      </Head>
      <OwnerTabs at="today" />
      <Suspense fallback={<DayBones now />}><Day day={day} /></Suspense>
    </DayState>
  );
}

const off = (n: number) => (n === 0 ? "Exact" : `${inr(Math.abs(n))} ${n > 0 ? "more" : "less"} than expected`);
/** A line that opens another page, with its figure. */
const Go = ({ href, icon, name, children }: { href: string; icon: IconName; name: string; children: string }) => (
  <Link href={href} className="row min-h-16"><Pic name={icon} /><span className="name flex-1">{name}</span><span className="text-right font-semibold">{children}</span><Icon name="next" size={18} weight={2.2} className="text-muted" /></Link>
);

async function Day({ day }: { day: string }) {
  const { today, d, waiting, dues, low, backup, facts } = await read(async (ctx) => (
    { today: ctx.today, d: await q.day(ctx, day), waiting: await q.waitingApprovals(ctx), dues: await q.dues(ctx), low: await q.lowCount(ctx), backup: await q.lastBackup(ctx), facts: await entryFacts(ctx) }
  ), { owner: true });
  const now = day === today, due = dues.filter((x) => x.due.amount > 0), c = d.closing, cash = d.tabs.cash, next = now ? "Tomorrow opens" : "The next day opens";
  return (
    <>
      <Approvals waiting={waiting} />
      {backup?.late && <Note>The last backup was on {showTime(backup.at)}. Tell the person who looks after the app.</Note>}
      <div className="flex flex-col gap-2 md:gap-3">
        {c ? (
          <section data-day-closed className="panel"><div className="mb-2.5 flex items-center gap-3"><Pic name="lock" /><h2>Day closed by {c.by}</h2></div>
            <p>Counted {inr(c.counted)}. {off(c.counted - c.expected)}.</p>
            <p className="mt-1 font-bold">{next} with {inr(c.left)} in the drawer.</p>
            {c.entries !== null && <p className="hint mt-1.5">{c.unchecked ? `${count(c.unchecked, "entry")} ${c.unchecked > 1 ? "were" : "was"} not checked. ${c.unchecked > 1 ? "They are" : "It is"} on the next day's list again.` : `All ${c.entries} entries were checked.`}</p>}
            {c.expected !== d.drawer && <p className="mt-1.5 font-semibold text-orange">Cash changed after closing. It should now have been {inr(d.drawer)}.</p>}
            {c.note && <p className="hint mt-1.5">Note: {c.note}</p>}
          </section>
        ) : (
          <section className="panel flex flex-wrap items-center gap-4">
            <div className="min-w-60 flex-1"><p className="text-[15px] font-medium text-muted">Cash that should be in the drawer</p><p className="huge my-0.5" data-testid="drawer">{inr(d.drawer)}</p>
              <p className="hint">{inr(cash.in)} in, less {inr(cash.out)} out{!d.startKnown && ". Not counting what was in it at the start"}</p></div>
            <Link className="btn btn-main max-md:w-full" href={`/today/close${now ? "" : `?day=${day}`}`}><Icon name="lock" size={19} />Close the day</Link>
          </section>
        )}
        <div className="grid grid-cols-2 gap-2 max-md:[&>:last-child]:col-span-2 md:grid-cols-3 md:gap-3">
          <Tile label="Sold" value={inr(d.sold)} note={count(d.bills, "bill")} href={`/sales?day=${day}`} />
          <Tile label="New credit" value={inr(d.credit)} note={d.creditors ? count(d.creditors, "party") : "None"} />
          <Tile label="Cash at home" value={inr(d.home)} note="Still the shop’s money" />
        </div>
      </div>
      <Summary now={now} tabs={d.tabs} closed={!!c} drawer={d.drawer} drawerKnown={d.startKnown} facts={facts} end={{ label: c ? "Left in the drawer" : "Should be in the drawer", amount: c ? c.left : d.drawer }} />
      <div className="grid md:grid-cols-2 md:gap-x-10">
        <Go href="/customers?show=due" icon="customers" name="Due now">{due.length ? `${count(due.length, "party")}, ${inr(due.reduce((a, x) => a + x.due.amount, 0))}` : "Nobody"}</Go>
        <Go href="/stock?low=1" icon="stock" name="Running low">{low ? count(low, "item") : "Nothing"}</Go>
      </div>
      <div className="grid gap-2.5 md:grid-cols-2 md:gap-3"><Link className="btn btn-big" href="/gst"><Icon name="file" />GST file for the accountant</Link><Link className="btn btn-big" href="/changes"><Icon name="clock" />Who changed what</Link></div>
    </>
  );
}
