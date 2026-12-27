import type { Metadata } from "next";
import Link from "next/link";
import { addDays } from "@/lib/dates";
import { inr, rupees } from "@/lib/money";
import { read } from "@/server/auth";
import { gstReport } from "@/server/gst";
import { Head, Tile } from "@/ui/bits";

export const metadata: Metadata = { title: "GST file" };
const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

export default async function Page({ searchParams }: PageProps<"/gst">) {
  const p = await searchParams;
  const { r, thisMonth } = await read(async (ctx) => {
    const thisMonth = ctx.today.slice(0, 7), last = addDays(`${thisMonth}-01`, -1).slice(0, 7), asked = String(p.month ?? "");
    return { thisMonth, r: await gstReport(ctx, /^20\d\d-(0[1-9]|1[0-2])$/.test(asked) && asked <= thisMonth ? asked : last) };
  }, { owner: true });
  const m = r.month, before = addDays(`${m}-01`, -1).slice(0, 7), next = addDays(`${m}-28`, 5).slice(0, 7);
  const net = (k: "taxable" | "cgst" | "sgst" | "igst") => r.sales[k] - r.returns[k];
  return (
    <>
      <Head title={`GST, ${monthName(m)}`} back="/today"><Link className="btn btn-small" href={`/gst?month=${before}`}>← {monthName(before).split(" ")[0]}</Link>{next <= thisMonth && <Link className="btn btn-small" href={`/gst?month=${next}`}>{monthName(next).split(" ")[0]} →</Link>}</Head>
      {m === thisMonth && <p className="warn">This month is not over yet. Send the file after the last day.</p>}
      {r.noHsn.length > 0 && <p className="warn">These items have no HSN code: {r.noHsn.join(", ")}. Add it under Stock before the next bill, and tell the accountant.</p>}
      {!r.shop.gstin && <p className="warn">The shop has no GST number yet. <Link className="underline" href="/settings/shop">Add it</Link></p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Tile label="Sales before tax" value={inr(net("taxable"))} note={`${r.sales.bills} bills${r.returns.notes ? `, less ${r.returns.notes} returns` : ""}`} />
        <Tile label="CGST" value={rupeesText(net("cgst"))} /><Tile label="SGST" value={rupeesText(net("sgst"))} />
        <Tile label="IGST" value={rupeesText(net("igst"))} note="Sales to other states" />
        <Tile label="GST to report" value={rupeesText(net("cgst") + net("sgst") + net("igst"))} note="On sales, before taking off GST on purchases" />
        <Tile label="Cancelled bills" value={String(r.docs.reduce((a, d) => a + d.cancelled, 0))} />
      </div>
      <a className="btn btn-main self-start max-md:w-full" href={`/api/files/gst/${m}`} download>Download the Excel file</a>
      <p className="hint">Send this file to your accountant. It has the same parts as the GSTR-1 form: registered buyers, others, returns, HSN and bill numbers.</p>
    </>
  );
}
const rupeesText = (n: number) => `${n < 0 ? "-" : ""}₹${rupees(Math.abs(n), true)}`;
