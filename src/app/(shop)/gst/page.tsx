import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { addDays, today } from "@/lib/dates";
import { inr, rupees } from "@/lib/money";
import { read, signedIn } from "@/server/auth";
import { gstReport } from "@/server/gst";
import { Head, Note, Tile } from "@/ui/bits";
import { Icon } from "@/ui/icons";
import { Bones, TileBones } from "@/ui/skeleton";

export const metadata: Metadata = { title: "GST file" };
const TILES = ["Sales before tax", "CGST", "SGST", "IGST", "GST to report", "Cancelled bills"];
const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

export default async function Page({ searchParams }: PageProps<"/gst">) {
  const p = await searchParams, thisMonth = today().slice(0, 7), last = addDays(`${thisMonth}-01`, -1).slice(0, 7), asked = String(p.month ?? "");
  const m = /^20\d\d-(0[1-9]|1[0-2])$/.test(asked) && asked <= thisMonth ? asked : last, before = addDays(`${m}-01`, -1).slice(0, 7), next = addDays(`${m}-28`, 5).slice(0, 7);
  await signedIn({ owner: true });
  return (
    <>
      <Head title={`GST, ${monthName(m)}`} back="/today"><Link className="btn" href={`/gst?month=${before}`}><Icon name="back" size={19} />{monthName(before).split(" ")[0]}</Link>{next <= thisMonth && <Link className="btn" href={`/gst?month=${next}`}>{monthName(next).split(" ")[0]}<Icon name="next" size={18} weight={2.2} /></Link>}</Head>
      <Suspense key={m} fallback={<Bones now><TileBones labels={TILES} /></Bones>}><Month m={m} thisMonth={thisMonth} /></Suspense>
    </>
  );
}

async function Month({ m, thisMonth }: { m: string; thisMonth: string }) {
  const r = await read((ctx) => gstReport(ctx, m), { owner: true });
  const net = (k: "taxable" | "cgst" | "sgst" | "igst") => r.sales[k] - r.returns[k];
  return (
    <>
      {m === thisMonth && <Note>This month is not over yet. Send the file after the last day.</Note>}
      {r.noHsn.length > 0 && <Note>These items have no HSN code: {r.noHsn.join(", ")}. Add it under Stock before the next bill, and tell the accountant.</Note>}
      {!r.shop.gstin && <Note>The shop has no GST number yet. <Link className="underline" href="/settings/shop">Add it</Link></Note>}
      <div className="grid grid-cols-2 gap-2 md:gap-3 lg:grid-cols-3">
        <Tile label="Sales before tax" value={inr(net("taxable"))} note={`${r.sales.bills} bills${r.returns.notes ? `, less ${r.returns.notes} returns` : ""}`} />
        <Tile label="CGST" value={rupeesText(net("cgst"))} /><Tile label="SGST" value={rupeesText(net("sgst"))} />
        <Tile label="IGST" value={rupeesText(net("igst"))} note="Sales to other states" />
        <Tile label="GST to report" value={rupeesText(net("cgst") + net("sgst") + net("igst"))} note="On sales, before taking off GST on purchases" />
        <Tile label="Cancelled bills" value={String(r.docs.reduce((a, d) => a + d.cancelled, 0))} />
      </div>
      <a className="btn btn-main min-h-[58px] self-start max-md:w-full" href={`/api/files/gst/${m}`} download><Icon name="down2" />Download the Excel file</a>
      <p className="hint">Send this file to your accountant. It has the same parts as the GSTR-1 form: registered buyers, others, returns, HSN and bill numbers.</p>
    </>
  );
}
const rupeesText = (n: number) => `${n < 0 ? "-" : ""}₹${rupees(Math.abs(n), true)}`;
