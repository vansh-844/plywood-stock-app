import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fullDay, showDay } from "@/lib/dates";
import { inr } from "@/lib/money";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { purchase } from "@/server/queries";
import { H2, Head, Note, Words } from "@/ui/bits";
import { Icon, Pic } from "@/ui/icons";
import { RatesForm } from "./rates-form";

export const metadata: Metadata = { title: "Purchase" };

export default async function Page({ params }: PageProps<"/purchases/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { p, owner } = await read(async (ctx) => ({ p: await purchase(ctx, id), owner: isOwner(ctx) }));
  if (!p) notFound();
  return (
    <div className="page max-w-[860px]">
      <Head title={p.number ? `Purchase ${p.number}` : "Purchase"} sub={[fullDay(p.day), p.billNo && `their bill ${p.billNo}`, `entered by ${p.by}`].filter(Boolean).join(", ")} back="/purchases"><Link className="btn" href={`/suppliers/${p.supplierId}`}><Icon name="user" size={19} />{p.supplier}</Link></Head>
      {p.status !== "ok" && <Note>Cancelled. {p.reason}</Note>}
      {p.note && <p className="tray">{p.note}</p>}
      <RatesForm key={`${p.status}${p.returns.length}`} p={p} owner={owner} />
      {p.returns.length > 0 && (
        <section aria-label="Sent back"><H2>Sent back</H2>
          <div className="list">{p.returns.map((r) => {
            const inside = <><Pic name="ret" /><Words name={r.number} sub={`${showDay(r.day)}, by ${r.by}. ${r.settle === "refund" ? "They gave the money back" : "Taken off what the shop owes"}`} />{r.total !== null && <span className="num amount">{inr(r.total)}</span>}</>;
            return owner ? <Link key={r.id} className="row" href={`/purchase-returns/${r.id}`}>{inside}</Link> : <div key={r.id} className="row">{inside}</div>;
          })}</div>
        </section>
      )}
    </div>
  );
}
