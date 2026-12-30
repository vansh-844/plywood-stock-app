import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { showDay } from "@/lib/dates";
import { count, METHOD_NAME, phoneText } from "@/lib/labels";
import { inr } from "@/lib/money";
import { read } from "@/server/auth";
import { isOwner, mayPayOut } from "@/server/context";
import { supplierPage } from "@/server/queries";
import { Empty, H2, Head, Words } from "@/ui/bits";
import { Icon, Pic } from "@/ui/icons";
import { CancelPayment } from "../../payments/cancel-payment";
import { EditSupplier } from "./edit-supplier";

export const metadata: Metadata = { title: "Supplier" };

export default async function Page({ params }: PageProps<"/suppliers/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { s, payOut, owner } = await read(async (ctx) => ({ s: await supplierPage(ctx, id), payOut: mayPayOut(ctx), owner: isOwner(ctx) }));
  if (!s) notFound();
  const v = s.supplier;
  return (
    <>
      <Head title={v.name} sub={["Supplier", phoneText(v.phone), v.address, v.gstin && `GST ${v.gstin}`].filter(Boolean).join(", ")} back="/stock/goods-in">
        <EditSupplier start={v} />{payOut && <Link className="btn btn-main" href={`/payments?out=1&supplier=${id}`}>Pay them</Link>}
      </Head>
      <div className="grid items-start gap-x-10 gap-y-4 lg:grid-cols-2">
        <section><H2>Goods received</H2>
          {s.goods.length ? <div className="list">{s.goods.map((g) => <Link key={g.id} href={`/stock/goods-in/${g.id}`} className={`row ${g.status === "ok" ? "" : "text-muted"}`}><Pic name="truck" /><Words name={g.billNo ? `Their bill ${g.billNo}` : "No bill number"} sub={`${showDay(g.day)}, ${count(g.items, "item")}`} />{g.status !== "ok" ? <span className="tag">Cancelled</span> : <Icon name="next" size={18} weight={2.2} className="text-muted" />}</Link>)}</div> : <Empty icon="truck">Nothing received yet</Empty>}
        </section>
        {payOut && <section><H2>Paid to them</H2>
          {s.payments.length ? <div className="list">{s.payments.map((p) => (
            <div key={p.id} className={`row ${p.status === "ok" ? "" : "text-muted"}`}><Pic name="payments" /><Words name={`${showDay(p.day)}, ${METHOD_NAME[p.method]}`} sub={[p.number, p.note, `by ${p.by}`].filter(Boolean).join(", ")} tags={p.status !== "ok" && <span className="tag whitespace-normal">Cancelled. {p.cancelReason}</span>} />
              <span className="flex flex-col items-end"><span className={`num amount ${p.status === "ok" ? "" : "line-through"}`}>{inr(p.amount)}</span>{owner && p.status === "ok" && <CancelPayment id={p.id} title={`Cancel ${inr(p.amount)} to ${p.name}?`} />}</span></div>
          ))}</div> : <Empty icon="payments">Nothing paid yet</Empty>}
        </section>}
      </div>
    </>
  );
}
