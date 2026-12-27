import type { Metadata } from "next";
import Link from "next/link";
import { isDay, showDay, today } from "@/lib/dates";
import { inr } from "@/lib/money";
import { read } from "@/server/auth";
import { bills } from "@/server/queries";
import { Empty, Head } from "@/ui/bits";

export const metadata: Metadata = { title: "Bills" };

export default async function Page({ searchParams }: PageProps<"/bills">) {
  const p = await searchParams, q = String(p.q ?? ""), day = isDay(String(p.day ?? "")) ? String(p.day) : "", page = Math.max(0, Math.trunc(Number(p.page)) || 0);
  const { rows, more } = await read((ctx) => bills(ctx, { q, day, page }));
  const link = (n: number) => `/bills?${new URLSearchParams({ q, day, page: String(n) })}`;
  return (
    <>
      <Head title="Bills" back="/" />
      <form className="flex flex-wrap items-end gap-3">
        <label className="min-w-52 flex-1"><span className="label">Bill number, name or phone</span><input className="field" type="search" name="q" defaultValue={q} /></label>
        <label className="w-44"><span className="label">Date</span><input className="field" type="date" name="day" defaultValue={day} max={today()} /></label>
        <button className="btn">Find</button>
      </form>
      {rows.length ? (
        <div className="list">
          {rows.map((b) => (
            <Link key={b.id} href={`/bills/${b.id}`} className={`row ${b.status === "cancelled" ? "text-muted" : ""}`}>
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{b.name || "Walk-in"}</span><span className="hint block">{b.number}, {showDay(b.day)}, by {b.by}</span></span>
              <span className="text-right">
                <span className={`num block font-semibold ${b.status === "cancelled" ? "line-through" : ""}`}>{inr(b.total)}</span>
                {b.status === "cancelled" ? <span className="tag">Cancelled</span> : b.credit > 0 && <span className="tag tag-warn">{inr(b.credit)} on credit</span>}
              </span>
            </Link>
          ))}
        </div>
      ) : <Empty>{q || day ? "No bill matches" : "No bills yet"}</Empty>}
      <div className="flex gap-3">
        {page > 0 && <Link className="btn" href={link(page - 1)}>Newer</Link>}
        {more && <Link className="btn" href={link(page + 1)}>Older</Link>}
      </div>
    </>
  );
}
