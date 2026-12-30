import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";
import { addDays, isDay, today } from "@/lib/dates";
import { CUSTOMER_COLUMNS, PRODUCT_COLUMNS } from "@/lib/sheet";
import { mayPayOut } from "@/server/context";
import { read } from "@/server/auth";
import { gstFile, gstReport } from "@/server/gst";
import { billPdf, creditNotePdf, receiptPdf, statementPdf } from "@/server/pdf";
import * as q from "@/server/queries";

const isId = (s: string) => /^[0-9a-f-]{36}$/.test(s);
const EXAMPLES: Record<string, string> = {
  products: [PRODUCT_COLUMNS, ["BWP ply 18 mm", "Plywood", "Century", "BWP", "18", "sq ft", "8x4 ft", "110", "18", "4412", "40", "10"], ["BWP ply 18 mm", "Plywood", "Century", "BWP", "18", "sq ft", "7x4 ft", "110", "18", "4412", "12", ""],
    ["Flush door 32 mm", "Doors", "", "Pine core", "32", "sq ft", "84x36 in", "145", "18", "4418", "11", "3"], ["SS hinge 4 inch", "Hardware", "", "", "", "piece", "", "45", "18", "8302", "160", "50"], ["Nails 2 inch", "Hardware", "", "", "", "kg", "", "95", "18", "7317", "25.5", "5"]].map((r) => r.join(",")).join("\r\n"),
  customers: [CUSTOMER_COLUMNS, ["Ramesh Contractor", "9810000012", "Sector 14", "", "18577", "14/12/2026", "50000"], ["Sunita Interiors", "9810000027", "", "", "0", "", "30000"]].map((r) => r.join(",")).join("\r\n"),
};

export async function GET(req: NextRequest, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params;
  const send = (body: Buffer | string, name: string, type: string, save = false) =>
    new Response(body as BodyInit, { headers: { "content-type": type, "cache-control": "private, no-store", "content-disposition": `${save ? "attachment" : "inline"}; filename="${name.replace(/[^\w.-]+/g, "-")}"` } });
  const pdf = async (b: Promise<Buffer>, name: string) => send(await b, `${name}.pdf`, "application/pdf");

  if (kind === "example" && EXAMPLES[id]) return send("\uFEFF" + EXAMPLES[id], `${id}-example.csv`, "text/csv; charset=utf-8", true);
  if (kind === "gst" && /^\d{4}-(0[1-9]|1[0-2])$/.test(id)) {
    const r = await read((ctx) => gstReport(ctx, id), { owner: true });
    return send(await gstFile(r), `GST-${id}.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", true);
  }
  if (!isId(id)) notFound();
  if (kind === "bill") {
    const [s, b] = await read(async (ctx) => [await q.shop(ctx), await q.bill(ctx, id)] as const);
    const rate = req.nextUrl.searchParams.get("rate") !== "no";
    if (b) return pdf(billPdf(s, b, { rate }), `Bill-${b.number}${rate ? "" : "-without-rate"}`);
  } else if (kind === "return") {
    const [s, n] = await read(async (ctx) => [await q.shop(ctx), await q.creditNote(ctx, id)] as const);
    if (n) return pdf(creditNotePdf(s, n), `Credit-note-${n.number}`);
  } else if (kind === "receipt") {
    const [s, p] = await read(async (ctx) => {
      const p = await q.payment(ctx, id);
      return [await q.shop(ctx), p && (p.direction === "in" || mayPayOut(ctx)) ? p : null] as const;
    });
    if (p) return pdf(receiptPdf(s, p), `${p.direction === "in" ? "Receipt" : "Voucher"}-${p.number ?? ""}`);
  } else if (kind === "statement") {
    const f = req.nextUrl.searchParams, to = isDay(f.get("to") ?? "") ? f.get("to")! : today();
    const [s, a] = await read(async (ctx) => [await q.shop(ctx), await q.account(ctx, id)] as const);
    const from = isDay(f.get("from") ?? "") ? f.get("from")! : (a?.rows[0]?.day ?? addDays(to, -90));
    if (a) return pdf(statementPdf(s, a, from, to), `Statement-${a.customer.name}`);
  }
  notFound();
}
