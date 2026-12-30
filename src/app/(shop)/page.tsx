import type { Metadata } from "next";
import Link from "next/link";
import { showDay } from "@/lib/dates";
import { count } from "@/lib/labels";
import { inr } from "@/lib/money";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { bills, heldBills, salesOf, type SaleType } from "@/server/queries";
import { Answer, Empty, H2, Head, SaleTag, Words } from "@/ui/bits";
import { Avatar, Icon } from "@/ui/icons";
import { Chips, DayButtons, Finder, pageLink, Pages, readListing } from "@/ui/listing";

export const metadata: Metadata = { title: "Sales" };
const TYPES = [["", "All"], ["retail", "Retail"], ["wholesale", "Wholesale"]] as const;

/** Today's sales, or another day's. A new sale has a page of its own, without this list. */
export default async function Page({ searchParams }: PageProps<"/">) {
  const p = await searchParams, type: SaleType | null = p.type === "retail" || p.type === "wholesale" ? p.type : null;
  const { q, day, page, rows, more, sum, held, today, owner } = await read(async (ctx) => {
    const f = readListing(p, ctx.today);
    return { ...f, ...(await bills(ctx, { ...f, type })), sum: f.day && !f.q ? await salesOf(ctx, f.day, type) : null, held: await heldBills(ctx), today: ctx.today, owner: isOwner(ctx) };
  });
  const keep = { q, day: day === today ? "" : day, type: type ?? "" }, kind = type ? `${type} ` : "";
  return (
    <>
      <Head title="Sales"><Link className="btn btn-main" href="/bills/new"><Icon name="plus" size={19} />New bill</Link><Link className="btn btn-big" href="/returns"><Icon name="ret" size={19} />Sale returns</Link></Head>
      {held.length > 0 && !q && (
        <section aria-label="Held bills">
          <H2>Held bills</H2>
          <div className="list">
            {held.map((h) => <Link key={h.id} href={`/bills/new?held=${h.id}`} className="row"><Avatar name={h.label} /><Words name={`${h.label}, ${inr(h.total)}`} sub={`By ${h.by}`} tags={h.approval && <Answer approval={h.approval} />} /><Icon name="next" size={18} weight={2.2} className="text-muted" /></Link>)}
          </div>
        </section>
      )}
      <Finder label="Bill number, name or phone" q={q} day={day} today={today} keep={{ type: type ?? "" }} />
      <Chips label="Kind of sale" items={TYPES.map(([t, text]) => ({ href: pageLink("/", { ...keep, type: t }), text, on: (type ?? "") === t }))} />
      <section aria-label="Sales">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2>{q ? `Found${day ? ` on ${showDay(day, today)}` : " in all days"}` : day === today ? "Today" : showDay(day, today)}</h2>
            {sum && <p className="hint mt-0.5 text-[15px]" data-testid="sales">{count(sum.bills, `${kind}bill`)}{owner && sum.bills > 0 && `, ${inr(sum.total)}${sum.credit ? `, ${inr(sum.credit)} of it on credit` : ""}`}</p>}
          </div>
          {day && <div className="flex gap-2"><DayButtons path="/" day={day} today={today} keep={{ q, type: type ?? "" }} /></div>}
        </div>
        {rows.length ? (
          <div className="list">
            {rows.map((b) => (
              <Link key={b.id} href={`/bills/${b.id}`} className={`row ${b.status === "cancelled" ? "text-muted" : ""}`}>
                <Avatar name={b.name || "Walk-in"} />
                <Words name={b.name || "Walk-in"} sub={[b.number, showDay(b.day, today), `by ${b.by}`].join(", ")} tags={(b.saleType || b.deliveryDate) && <><SaleTag type={b.saleType} />{b.deliveryDate && b.status === "ok" && <span className="tag">Delivery {showDay(b.deliveryDate, today)}</span>}</>} />
                <span className="text-right">
                  <span className={`num amount block ${b.status === "cancelled" ? "line-through" : ""}`}>{inr(b.total)}</span>
                  {b.status === "cancelled" ? <span className="tag mt-1">Cancelled</span> : b.credit > 0 && <span className="tag tag-warn mt-1">{inr(b.credit)} on credit</span>}
                </span>
              </Link>
            ))}
          </div>
        ) : <Empty icon={q ? "search" : "bill"}>{q ? "No bill matches" : `No ${kind}sales on this day`}</Empty>}
      </section>
      <Pages path="/" page={page} more={more} keep={keep} />
    </>
  );
}
