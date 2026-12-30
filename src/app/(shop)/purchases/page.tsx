import type { Metadata } from "next";
import Link from "next/link";
import { showDay } from "@/lib/dates";
import { count } from "@/lib/labels";
import { inr } from "@/lib/money";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { purchases, purchasesOf } from "@/server/queries";
import { Empty, Head, Words } from "@/ui/bits";
import { Icon, Pic } from "@/ui/icons";
import { DayButtons, Finder, Pages, readListing } from "@/ui/listing";

export const metadata: Metadata = { title: "Purchases" };

export default async function Page({ searchParams }: PageProps<"/purchases">) {
  const p = await searchParams;
  const { q, day, page, rows, more, sum, latest, today, owner } = await read(async (ctx) => {
    const f = readListing(p, ctx.today), found = await purchases(ctx, f), quiet = !f.q && f.day === ctx.today && !found.rows.length;
    // Most days nothing comes in. Then the latest ones are more use than an empty page
    return { ...f, ...found, sum: f.day && !f.q ? await purchasesOf(ctx, f.day) : null, latest: quiet ? (await purchases(ctx, {})).rows.slice(0, 20) : [], today: ctx.today, owner: isOwner(ctx) };
  });
  const list = (shown: typeof rows) => (
    <div className="list">
      {shown.map((r) => (
        <Link key={r.id} href={`/purchases/${r.id}`} className={`row ${r.status === "ok" ? "" : "text-muted"}`}>
          <Pic name="truck" />
          <Words name={r.supplier} sub={[r.number, showDay(r.day, today), r.billNo && `their bill ${r.billNo}`, count(r.items, "item"), `by ${r.by}`].filter(Boolean).join(", ")} />
          <span className="text-right">
            {!!r.total && <span className={`num amount block ${r.status === "ok" ? "" : "line-through"}`}>{inr(r.total)}</span>}
            {r.status !== "ok" ? <span className="tag mt-1">Cancelled</span> : r.missing ? <span className="tag tag-warn mt-1">Rate missing</span> : !r.total && <Icon name="next" size={18} weight={2.2} className="text-muted" />}
          </span>
        </Link>
      ))}
    </div>
  );
  return (
    <>
      <Head title="Purchases"><Link className="btn btn-main" href="/purchases/new"><Icon name="plus" size={19} />New purchase</Link>{owner && <Link className="btn btn-big" href="/purchase-returns"><Icon name="ret" size={19} />Purchase returns</Link>}</Head>
      <Finder label="Bill number or supplier" q={q} day={day} today={today} />
      <section aria-label="Purchases">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2>{q ? `Found${day ? ` on ${showDay(day, today)}` : " in all days"}` : day === today ? "Today" : showDay(day, today)}</h2>
            {sum && <p className="hint mt-0.5 text-[15px]">{sum.n ? count(sum.n, "purchase") : "No purchases"}{!!sum.total && `, ${inr(sum.total)}`}</p>}
          </div>
          {day && <div className="flex gap-2"><DayButtons path="/purchases" day={day} today={today} keep={{ q }} /></div>}
        </div>
        {rows.length ? list(rows) : !latest.length && <Empty icon={q ? "search" : "truck"}>{q ? "No purchase matches" : "No purchases on this day"}</Empty>}
      </section>
      {latest.length > 0 && <section aria-label="Latest purchases"><h2>Before today</h2>{list(latest)}</section>}
      <Pages path="/purchases" page={page} more={more} keep={{ q, day: day === today ? "" : day }} />
    </>
  );
}
