import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { showDay, today } from "@/lib/dates";
import { count } from "@/lib/labels";
import { inr } from "@/lib/money";
import { read, signedIn } from "@/server/auth";
import { isOwner } from "@/server/context";
import { purchases, purchasesOf } from "@/server/queries";
import { Empty, Words } from "@/ui/bits";
import { Icon, Pic } from "@/ui/icons";
import { DayHead, Finder, pageLink, Pages, readListing, type Listing } from "@/ui/listing";
import { Bones, FiguresBones, RowBones } from "@/ui/skeleton";
import { PurchasesHead } from "../heads";

export const metadata: Metadata = { title: "Purchases" };

export default async function Page({ searchParams }: PageProps<"/purchases">) {
  const p = await searchParams, now = today(), f = readListing(p, now), owner = isOwner(await signedIn());
  return (
    <>
      <PurchasesHead owner={owner} />
      <Finder path="/purchases" label="Bill number or supplier" q={f.q} day={f.day} today={now} />
      <Suspense key={pageLink("/purchases", { q: f.q, day: f.day, page: String(f.page) })} fallback={<section><DayHead path="/purchases" {...f} today={now}><FiguresBones /></DayHead><Bones now><RowBones /></Bones></section>}>
        <Purchases f={f} />
      </Suspense>
    </>
  );
}

async function Purchases({ f }: { f: Listing }) {
  const { q, day, page } = f;
  const { rows, more, sum, latest, today } = await read(async (ctx) => {
    const found = await purchases(ctx, f), quiet = !q && day === ctx.today && !found.rows.length;
    // Most days nothing comes in. Then the latest ones are more use than an empty page
    return { ...found, sum: day && !q ? await purchasesOf(ctx, day) : null, latest: quiet ? (await purchases(ctx, {})).rows.slice(0, 20) : [], today: ctx.today };
  });
  const list = (shown: typeof rows) => (
    <div className="list">
      {shown.map((r) => (
        <Link key={r.id} href={`/purchases/${r.id}`} prefetch={false} className={`row ${r.status === "ok" ? "" : "text-muted"}`}>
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
      <section aria-label="Purchases">
        <DayHead path="/purchases" {...f} today={today}>
          {sum && <p className="hint mt-0.5 text-[15px]">{sum.n ? count(sum.n, "purchase") : "No purchases"}{!!sum.total && `, ${inr(sum.total)}`}</p>}
        </DayHead>
        {rows.length ? list(rows) : !latest.length && <Empty icon={q ? "search" : "truck"}>{q ? "No purchase matches" : "No purchases on this day"}</Empty>}
      </section>
      {latest.length > 0 && <section aria-label="Latest purchases"><h2>Before today</h2>{list(latest)}</section>}
      <Pages path="/purchases" page={page} more={more} keep={{ q, day: day === today ? "" : day }} />
    </>
  );
}
