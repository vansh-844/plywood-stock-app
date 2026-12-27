import type { Metadata } from "next";
import Link from "next/link";
import { showTime } from "@/lib/dates";
import { read } from "@/server/auth";
import { changes } from "@/server/queries";
import { Empty, Head } from "@/ui/bits";

export const metadata: Metadata = { title: "Who changed what" };

export default async function Page({ searchParams }: PageProps<"/changes">) {
  const p = await searchParams, q = String(p.q ?? ""), before = Math.trunc(Number(p.before)) || undefined;
  const rows = await read((ctx) => changes(ctx, { q, before }), { owner: true });
  return (
    <>
      <Head title="Who changed what" sub="Nobody can edit or delete this list" back="/today" />
      <form className="flex items-end gap-3"><label className="flex-1"><span className="label">Name, bill number or word</span><input className="field" type="search" name="q" defaultValue={q} /></label><button className="btn">Find</button></form>
      {rows.length ? <div className="list">{rows.map((r) => (
        <div key={r.seq} className="row"><span className="flex-1">{r.link ? <Link className="hover:underline" href={r.link}>{r.summary}</Link> : r.summary}<span className="hint block">{r.by}, {showTime(r.at)}</span></span></div>
      ))}</div> : <Empty>Nothing matches</Empty>}
      {rows.length === 100 && <Link className="btn self-start" href={`/changes?${new URLSearchParams({ q, before: String(rows[99].seq) })}`}>Older</Link>}
    </>
  );
}
