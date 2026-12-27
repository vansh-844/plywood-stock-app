import type { Metadata } from "next";
import Link from "next/link";
import { addDays, isDay, showDay, showTime } from "@/lib/dates";
import { count, sizeText } from "@/lib/labels";
import { inr } from "@/lib/money";
import { read } from "@/server/auth";
import * as q from "@/server/queries";
import { Empty, Head, Tile } from "@/ui/bits";
import { CloseDay } from "./close-day";
import { Approvals } from "./approvals";

export const metadata: Metadata = { title: "Today" };

export default async function Page({ searchParams }: PageProps<"/today">) {
  const p = await searchParams;
  const { day, today, d, waiting, dues, low, backup } = await read(async (ctx) => {
    const day = isDay(String(p.day ?? "")) && String(p.day) <= ctx.today ? String(p.day) : ctx.today;
    return { day, today: ctx.today, d: await q.day(ctx, day), waiting: await q.waitingApprovals(ctx), dues: await q.dues(ctx), low: await q.lowStock(ctx), backup: await q.lastBackup(ctx) };
  }, { owner: true });
  const now = day === today;
  return (
    <>
      <Head title={now ? "Today" : showDay(day, today)} sub={now ? showDay(day, "") : undefined}>
        <Link className="btn btn-small" href={`/today?day=${addDays(day, -1)}`}>← Day before</Link>
        {!now && <Link className="btn btn-small" href={`/today?day=${addDays(day, 1)}`}>Next day →</Link>}
      </Head>
      <Approvals waiting={waiting} />
      {backup?.late && <p className="warn">The last backup was on {showTime(backup.at)}. Tell the person who looks after the app.</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Tile label="Sold" value={inr(d.sold)} note={count(d.bills, "bill")} href={`/bills?day=${day}`} />
        <Tile label="New credit" value={inr(d.credit)} note={d.creditors ? count(d.creditors, "customer") : "None"} />
        <Tile label="Cash from sales" value={inr(d.saleCash)} />
        <Tile label="UPI, bank and cheque" value={inr(d.saleBank)} note="From sales" />
        <Tile label="Old dues received" value={inr(d.duesIn)} note={d.duesCash ? `${inr(d.duesCash)} in cash` : undefined} href={`/payments?day=${day}`} />
        <Tile label="Paid out" value={inr(d.out)} note={d.outCash ? `${inr(d.outCash)} in cash` : undefined} href={`/payments?out=1&day=${day}`} />
      </div>
      {d.returns.n > 0 && <p className="hint">{count(d.returns.n, "return")} worth {inr(d.returns.total)}</p>}
      <CloseDay key={day} day={day} dayName={now ? "today" : showDay(day, today)} start={d.start} startKnown={d.startKnown} moved={d.moved} closing={d.closing} />
      <div className="grid items-start gap-4 md:grid-cols-2">
        <section><div className="mb-1 flex items-center justify-between"><h2>Oldest dues</h2><Link className="link" href="/customers">All dues, {inr(dues.reduce((a, x) => a + x.balance, 0))}</Link></div>
          {dues.length ? <div className="list">{dues.slice(0, 5).map((x) => <Link key={x.id} href={`/customers/${x.id}`} className="row"><span className="flex-1"><span className="block font-medium">{x.name}</span><span className="hint block">Oldest is {count(x.aged.oldestDays, "day")}</span></span><span className="num font-semibold">{inr(x.balance)}</span></Link>)}</div> : <Empty>Nobody owes anything</Empty>}
        </section>
        <section><div className="mb-1 flex items-center justify-between"><h2>Running low</h2><Link className="link" href="/stock?low=1">See all {low.length || ""}</Link></div>
          {low.length ? <div className="list">{low.slice(0, 5).map(({ item, size }) => <Link key={size.id} href={`/stock/${item.id}`} className="row"><span className="flex-1 font-medium">{[item.name, sizeText(size, item.dimUnit)].filter(Boolean).join(", ")}</span><span className="tag tag-warn">{size.qty > 0 ? `${count(size.qty, item.word)} left` : "None left"}</span></Link>)}</div> : <Empty>Nothing is running low</Empty>}
        </section>
      </div>
      <div className="grid gap-3 sm:grid-cols-2"><Link className="btn" href="/gst">GST file for the accountant</Link><Link className="btn" href="/changes">Who changed what</Link></div>
    </>
  );
}
