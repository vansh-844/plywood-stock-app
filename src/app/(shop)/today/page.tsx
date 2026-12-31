import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { addDays, isDay, showDay, showTime, today as todayIs } from "@/lib/dates";
import { dueText } from "@/lib/dues";
import { count, sizeText } from "@/lib/labels";
import { inr } from "@/lib/money";
import { read, signedIn } from "@/server/auth";
import * as q from "@/server/queries";
import { Empty, H2, Head, Note, Tile, Words } from "@/ui/bits";
import { Avatar, goodsIcon, Icon, Pic } from "@/ui/icons";
import { OwnerTabs } from "../heads";
import { CloseDay } from "./close-day";
import { Approvals } from "./approvals";
import { DayBones } from "./day-bones";

export const metadata: Metadata = { title: "Today" };

export default async function Page({ searchParams }: PageProps<"/today">) {
  const p = await searchParams, today = todayIs(), asked = String(p.day ?? ""), day = isDay(asked) && asked <= today ? asked : today, now = day === today;
  await signedIn({ owner: true });
  return (
    <>
      <Head title={now ? "Today" : showDay(day, today)} sub={now ? showDay(day, "") : undefined}>
        <Link className="btn" href={`/today?day=${addDays(day, -1)}`}><Icon name="back" size={19} />Day before</Link>
        {!now && <Link className="btn" href={`/today?day=${addDays(day, 1)}`}>Next day<Icon name="next" size={18} weight={2.2} /></Link>}
      </Head>
      <OwnerTabs at="today" />
      <Suspense key={day} fallback={<DayBones now />}><Day day={day} /></Suspense>
    </>
  );
}

async function Day({ day }: { day: string }) {
  const { today, d, waiting, dues, low, backup } = await read(async (ctx) => (
    { today: ctx.today, d: await q.day(ctx, day), waiting: await q.waitingApprovals(ctx), dues: await q.dues(ctx), low: await q.lowStock(ctx), backup: await q.lastBackup(ctx) }
  ), { owner: true });
  const now = day === today, due = dues.filter((x) => x.due.amount > 0).sort((a, b) => b.due.late - a.due.late || b.due.amount - a.due.amount);
  return (
    <>
      <Approvals waiting={waiting} />
      {backup?.late && <Note>The last backup was on {showTime(backup.at)}. Tell the person who looks after the app.</Note>}
      <div className="grid grid-cols-2 gap-2 md:gap-3 lg:grid-cols-3">
        <Tile label="Sold" value={inr(d.sold)} note={count(d.bills, "bill")} href={`/sales?day=${day}`} />
        <Tile label="New credit" value={inr(d.credit)} note={d.creditors ? count(d.creditors, "party") : "None"} />
        <Tile label="Cash from sales" value={inr(d.saleCash)} />
        <Tile label="UPI, bank and cheque" value={inr(d.saleBank)} note="From sales" />
        <Tile label="Old dues received" value={inr(d.duesIn)} note={d.duesCash ? `${inr(d.duesCash)} in cash` : undefined} href={`/payments?day=${day}`} />
        <Tile label="Paid out" value={inr(d.out)} note={d.outCash ? `${inr(d.outCash)} in cash` : undefined} href={`/payments?out=1&day=${day}`} />
      </div>
      {(d.returns.n > 0 || d.supplierIn > 0 || d.direct > 0) && <p className="hint">{[d.returns.n > 0 && `${count(d.returns.n, "sale return")} worth ${inr(d.returns.total)}`, d.supplierIn > 0 && `${inr(d.supplierIn)} back from suppliers${d.supplierCash ? `, ${inr(d.supplierCash)} in cash` : ""}`, d.direct > 0 && `${inr(d.direct)} paid by parties directly to suppliers`].filter(Boolean).join(". ")}</p>}
      <CloseDay key={day} day={day} dayName={now ? "today" : showDay(day, today)} start={d.start} startKnown={d.startKnown} moved={d.moved} closing={d.closing} />
      <div className="grid items-start gap-x-10 gap-y-4 lg:grid-cols-2">
        <section><H2 right={<Link className="link" href="/customers">All dues, {inr(dues.reduce((a, x) => a + x.balance, 0))}</Link>}>Due now</H2>
          {due.length ? <div className="list">{due.slice(0, 5).map((x) => <Link key={x.id} href={`/customers/${x.id}`} prefetch={false} className="row"><Avatar name={x.name} /><Words name={x.name} sub={x.due.late ? dueText(x.due) : "Due today"} /><span className="num amount">{inr(x.due.amount)}</span></Link>)}{due.length > 5 && <Link className="link" href="/customers?show=due">See all {due.length}</Link>}</div> : <Empty icon="check">Nobody has to pay today</Empty>}
        </section>
        <section><H2 right={<Link className="link" href="/stock?low=1">See all {low.length || ""}</Link>}>Running low</H2>
          {low.length ? <div className="list">{low.slice(0, 5).map(({ item, size }) => <Link key={size.id} href={`/stock/${item.id}`} prefetch={false} className="row"><Pic name={goodsIcon(item.word)} /><Words name={[item.name, sizeText(size, item.dimUnit)].filter(Boolean).join(", ")} /><span className="tag tag-warn">{size.qty > 0 ? `${count(size.qty, item.word)} left` : "None left"}</span></Link>)}</div> : <Empty icon="check">Nothing is running low</Empty>}
        </section>
      </div>
      <div className="grid gap-2.5 md:grid-cols-2 md:gap-3"><Link className="btn btn-big" href="/gst"><Icon name="file" />GST file for the accountant</Link><Link className="btn btn-big" href="/changes"><Icon name="clock" />Who changed what</Link></div>
    </>
  );
}
