import type { Metadata } from "next";
import Link from "next/link";
import { showDay } from "@/lib/dates";
import { count } from "@/lib/labels";
import { read } from "@/server/auth";
import { goodsIn, suppliers } from "@/server/queries";
import { Empty, H2, Head, Words } from "@/ui/bits";
import { Icon, Pic } from "@/ui/icons";

export const metadata: Metadata = { title: "Goods received" };

export default async function Page() {
  const { rows, people } = await read(async (ctx) => ({ rows: await goodsIn(ctx), people: await suppliers(ctx) }));
  return (
    <>
      <Head title="Goods received" back="/stock"><Link className="btn btn-main" href="/stock/goods-in/new"><Icon name="truck" />Goods came in</Link></Head>
      {rows.length ? <div className="list">
        {rows.map((r) => (
          <Link key={r.id} href={`/stock/goods-in/${r.id}`} className={`row ${r.status === "ok" ? "" : "text-muted"}`}>
            <Pic name="truck" /><Words name={r.supplier} sub={[showDay(r.day), r.billNo && `their bill ${r.billNo}`, count(r.items, "item"), `by ${r.by}`].filter(Boolean).join(", ")} />
            {r.status !== "ok" ? <span className="tag">Cancelled</span> : r.missing ? <span className="tag tag-warn">Cost missing</span> : <Icon name="next" size={18} weight={2.2} className="text-muted" />}
          </Link>
        ))}
      </div> : <Empty icon="truck">Nothing received yet</Empty>}
      {people.length > 0 && <section><H2>Suppliers</H2><div className="mt-1 flex flex-wrap gap-2">{people.map((s) => <Link key={s.id} className="chip" href={`/suppliers/${s.id}`}>{s.name}</Link>)}</div></section>}
    </>
  );
}
