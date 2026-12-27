import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { showDay } from "@/lib/dates";
import { count, METHOD_NAME, phoneText } from "@/lib/labels";
import { inr } from "@/lib/money";
import { read } from "@/server/auth";
import { isOwner, mayPayOut } from "@/server/context";
import { supplierPage } from "@/server/queries";
import { Empty, Head } from "@/ui/bits";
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
        <EditSupplier start={v} />{payOut && <Link className="btn" href={`/payments?out=1&supplier=${id}`}>Pay them</Link>}
      </Head>
      <div className="grid items-start gap-4 md:grid-cols-2">
        <section><h2 className="mb-2">Goods received</h2>
          {s.goods.length ? <div className="list">{s.goods.map((g) => <Link key={g.id} href={`/stock/goods-in/${g.id}`} className="row"><span className="flex-1"><span className="block font-medium">{g.billNo ? `Their bill ${g.billNo}` : "No bill number"}</span><span className="hint block">{showDay(g.day)}, {count(g.items, "item")}</span></span>{g.status !== "ok" && <span className="tag">Cancelled</span>}</Link>)}</div> : <Empty>Nothing received yet</Empty>}
        </section>
        {payOut && <section><h2 className="mb-2">Paid to them</h2>
          {s.payments.length ? <div className="list">{s.payments.map((p) => (
            <div key={p.id} className="row"><span className="flex-1"><span className="block font-medium">{showDay(p.day)}, {METHOD_NAME[p.method]}</span><span className="hint block">{[p.number, p.note, `by ${p.by}`].filter(Boolean).join(", ")}</span>{p.status !== "ok" && <span className="tag">Cancelled. {p.cancelReason}</span>}</span>
              <span className="text-right"><span className={`num block font-semibold ${p.status === "ok" ? "" : "line-through"}`}>{inr(p.amount)}</span>{owner && p.status === "ok" && <CancelPayment id={p.id} title={`Cancel ${inr(p.amount)} to ${p.name}?`} />}</span></div>
          ))}</div> : <Empty>Nothing paid yet</Empty>}
        </section>}
      </div>
    </>
  );
}
