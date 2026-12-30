import type { Metadata } from "next";
import Link from "next/link";
import { isDay, showDay, today } from "@/lib/dates";
import { inr } from "@/lib/money";
import { read } from "@/server/auth";
import { bills } from "@/server/queries";
import { Empty, Head, SearchBox, Words } from "@/ui/bits";
import { Avatar, Icon } from "@/ui/icons";

export const metadata: Metadata = { title: "Bills" };

export default async function Page({ searchParams }: PageProps<"/bills">) {
  const p = await searchParams, q = String(p.q ?? ""), day = isDay(String(p.day ?? "")) ? String(p.day) : "", page = Math.max(0, Math.trunc(Number(p.page)) || 0);
  const { rows, more } = await read((ctx) => bills(ctx, { q, day, page }));
  const link = (n: number) => `/bills?${new URLSearchParams({ q, day, page: String(n) })}`;
  return (
    <>
      <Head title="Bills" back="/" />
      <form className="flex flex-wrap items-end gap-2.5">
        <div className="min-w-0 flex-1 max-md:min-w-full"><SearchBox label="Bill number, name or phone" name="q" defaultValue={q} /></div>
        <label className="max-md:flex-1 md:w-48"><span className="sr-only">Date</span><input className="field md:min-h-[58px]" type="date" name="day" defaultValue={day} max={today()} /></label>
        <button className="btn min-h-[52px] md:min-h-[58px]">Find</button>
      </form>
      {rows.length ? (
        <div className="list">
          {rows.map((b) => (
            <Link key={b.id} href={`/bills/${b.id}`} className={`row ${b.status === "cancelled" ? "text-muted" : ""}`}>
              <Avatar name={b.name || "Walk-in"} />
              <Words name={b.name || "Walk-in"} sub={`${b.number}, ${showDay(b.day)}, by ${b.by}`} />
              <span className="text-right">
                <span className={`num amount block ${b.status === "cancelled" ? "line-through" : ""}`}>{inr(b.total)}</span>
                {b.status === "cancelled" ? <span className="tag mt-1">Cancelled</span> : b.credit > 0 && <span className="tag tag-warn mt-1">{inr(b.credit)} on credit</span>}
              </span>
            </Link>
          ))}
        </div>
      ) : <Empty icon={q || day ? "search" : "bill"}>{q || day ? "No bill matches" : "No bills yet"}</Empty>}
      <div className="flex gap-2.5 empty:hidden">
        {page > 0 && <Link className="btn" href={link(page - 1)}><Icon name="back" size={19} />Newer</Link>}
        {more && <Link className="btn" href={link(page + 1)}>Older<Icon name="next" size={18} weight={2.2} /></Link>}
      </div>
    </>
  );
}
