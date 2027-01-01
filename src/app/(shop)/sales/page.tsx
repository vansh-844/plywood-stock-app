import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { showDay, today } from "@/lib/dates";
import { count } from "@/lib/labels";
import { inr } from "@/lib/money";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { bills, heldBills, salesOf, type SaleType } from "@/server/queries";
import { myExpenses } from "@/server/summary";
import { Answer, Empty, H2, SaleTag, Words } from "@/ui/bits";
import { Avatar, Icon } from "@/ui/icons";
import { Chips, DayHead, Finder, pageLink, Pages, readListing, type Listing } from "@/ui/listing";
import { Bones, FiguresBones, RowBones } from "@/ui/skeleton";
import { SalesHead } from "../heads";

export const metadata: Metadata = { title: "Sales" };
const TYPES = [["", "All"], ["retail", "Retail"], ["wholesale", "Wholesale"]] as const;

/** Today's sales, or another day's. A new sale has a page of its own, without this list. */
export default async function Page({ searchParams }: PageProps<"/sales">) {
  const p = await searchParams, type: SaleType | null = p.type === "retail" || p.type === "wholesale" ? p.type : null;
  const now = today(), f = readListing(p, now), keep = { q: f.q, day: f.day === now ? "" : f.day, type: type ?? "" };
  const { held, own } = await read(async (ctx) => ({ held: await heldBills(ctx), own: await myExpenses(ctx) }));
  return (
    <>
      <SalesHead own={own} />
      {held.length > 0 && !f.q && (
        <section aria-label="Held bills">
          <H2>Held bills</H2>
          <div className="list">
            {held.map((h) => <Link key={h.id} href={`/bills/new?held=${h.id}`} prefetch={false} className="row"><Avatar name={h.label} /><Words name={`${h.label}, ${inr(h.total)}`} sub={`By ${h.by}`} tags={h.approval && <Answer approval={h.approval} />} /><Icon name="next" size={18} weight={2.2} className="text-muted" /></Link>)}
          </div>
        </section>
      )}
      <Finder path="/sales" label="Bill number, name or phone" q={f.q} day={f.day} today={now} keep={{ type: type ?? "" }} />
      <Chips label="Kind of sale" items={TYPES.map(([t, text]) => ({ href: pageLink("/sales", { ...keep, type: t }), text, on: (type ?? "") === t }))} />
      <Suspense key={pageLink("/sales", { ...keep, page: String(f.page) })} fallback={<section><DayHead path="/sales" {...f} today={now} keep={{ type: type ?? "" }}><FiguresBones /></DayHead><Bones now><RowBones label /></Bones></section>}>
        <Sales f={f} type={type} keep={keep} />
      </Suspense>
    </>
  );
}

async function Sales({ f, type, keep }: { f: Listing; type: SaleType | null; keep: Record<string, string> }) {
  const { q, day, page } = f, kind = type ? `${type} ` : "";
  const { rows, more, sum, today, owner } = await read(async (ctx) => ({ ...(await bills(ctx, { ...f, type })), sum: day && !q ? await salesOf(ctx, day, type) : null, today: ctx.today, owner: isOwner(ctx) }));
  return (
    <>
      <section aria-label="Sales">
        <DayHead path="/sales" {...f} today={today} keep={{ type: type ?? "" }}>
          {sum && <p className="hint mt-0.5 text-[15px]" data-testid="sales">{count(sum.bills, `${kind}bill`)}{owner && sum.bills > 0 && `, ${inr(sum.total)}${sum.credit ? `, ${inr(sum.credit)} of it on credit` : ""}`}</p>}
        </DayHead>
        {rows.length ? (
          <div className="list">
            {rows.map((b) => (
              <Link key={b.id} href={`/bills/${b.id}`} prefetch={false} className={`row ${b.status === "cancelled" ? "text-muted" : ""}`}>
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
      <Pages path="/sales" page={page} more={more} keep={keep} />
    </>
  );
}
