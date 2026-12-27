import type { Metadata } from "next";
import Link from "next/link";
import { showDay } from "@/lib/dates";
import { count } from "@/lib/labels";
import { read } from "@/server/auth";
import { goodsIn, suppliers } from "@/server/queries";
import { Empty, Head } from "@/ui/bits";

export const metadata: Metadata = { title: "Goods received" };

export default async function Page() {
  const { rows, people } = await read(async (ctx) => ({ rows: await goodsIn(ctx), people: await suppliers(ctx) }));
  return (
    <>
      <Head title="Goods received" back="/stock"><Link className="btn btn-main" href="/stock/goods-in/new">Goods came in</Link></Head>
      {rows.length ? <div className="list">
        {rows.map((r) => (
          <Link key={r.id} href={`/stock/goods-in/${r.id}`} className="row">
            <span className="flex-1"><span className="block font-medium">{r.supplier}</span><span className="hint block">{[showDay(r.day), r.billNo && `their bill ${r.billNo}`, count(r.items, "item"), `by ${r.by}`].filter(Boolean).join(", ")}</span></span>
            {r.status !== "ok" ? <span className="tag">Cancelled</span> : !!r.missing && <span className="tag tag-warn">Cost missing</span>}
          </Link>
        ))}
      </div> : <Empty>Nothing received yet</Empty>}
      {people.length > 0 && <section><h2 className="mb-2">Suppliers</h2><div className="flex flex-wrap gap-2">{people.map((s) => <Link key={s.id} className="chip" href={`/suppliers/${s.id}`}>{s.name}</Link>)}</div></section>}
    </>
  );
}
