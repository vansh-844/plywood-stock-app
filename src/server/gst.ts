import "server-only";
import writeExcelFile from "write-excel-file/node";
import { sqft } from "@/lib/bill-math";
import { fullDay } from "@/lib/dates";
import { STATES } from "@/lib/gst";
import { shop } from "./queries";
import type { Ctx } from "./context";

/** Sales to an unregistered buyer in another state are listed one by one above this. Rs 1 lakh since August 2024. */
const LARGE_B2C = 1_00_000_00;

type Tax = { taxable: number; igst: number; cgst: number; sgst: number };
const zero = (): Tax => ({ taxable: 0, igst: 0, cgst: 0, sgst: 0 });
const add = (a: Tax, b: Tax, sign = 1) => {
  for (const k of ["taxable", "igst", "cgst", "sgst"] as const) a[k] += sign * b[k];
};
type DocRow = Tax & { gstin: string | null; name: string; number: string; day: string; total: number; place: string; rate: number; billNumber: string; billDay: string };
export type GstReport = {
  shop: { name: string; gstin: string | null }; month: string;
  sales: Tax & { bills: number; total: number; /** freight and other charges, in the total without GST */ charges: number }; returns: Tax & { notes: number; total: number };
  b2b: DocRow[]; b2cl: DocRow[]; b2cs: (Tax & { place: string; interState: boolean; rate: number })[]; cdnr: DocRow[]; cdnur: DocRow[];
  hsn: (Tax & { group: "B2B" | "B2C"; hsn: string; uqc: string; rate: number; qty: number })[];
  docs: { what: string; from: string; to: string; total: number; cancelled: number }[];
  noHsn: string[];
};

/** The month's sales in the groups of GSTR-1. Cancelled bills are left out and only counted under documents. */
export async function gstReport(ctx: Ctx, month: string): Promise<GstReport> {
  const from = `${month}-01`;
  const where = "date_trunc('month', %d) = $1::date";
  const lines = await ctx.tx.many(
    `select 1 as sign, b.id as doc, b.number, b.bill_date as day, b.total, b.number as "billNumber", b.bill_date as "billDay", b.total as "billTotal", b.freight + b.other_charge as charges, b.customer_gstin as gstin, b.customer_name as name,
       b.place_state as place, b.inter_state as inter, i.gst_bp as rate, i.hsn, i.uqc, i.name as item, i.unit, i.dim_unit as "dimUnit", i.length, i.width, i.qty, i.taxable, i.igst, i.cgst, i.sgst
       from bills b join bill_items i on i.bill_id = b.id where b.status = 'ok' and ${where.replace("%d", "b.bill_date")}
     union all
     select -1, n.id, n.number, n.note_date, n.total, b.number, b.bill_date, b.total, 0, b.customer_gstin, b.customer_name,
       b.place_state, b.inter_state, i.gst_bp, i.hsn, i.uqc, i.name, i.unit, i.dim_unit, i.length, i.width, r.qty, r.taxable, r.igst, r.cgst, r.sgst
       from credit_notes n join bills b on b.id = n.bill_id join credit_note_items r on r.credit_note_id = n.id join bill_items i on i.id = r.bill_item_id where ${where.replace("%d", "n.note_date")}
     order by day, number`, [from]);

  const s = await shop(ctx);
  const out: GstReport = {
    shop: { name: s.name, gstin: s.gstin }, month, sales: { ...zero(), bills: 0, total: 0, charges: 0 }, returns: { ...zero(), notes: 0, total: 0 },
    b2b: [], b2cl: [], b2cs: [], cdnr: [], cdnur: [], hsn: [], docs: [], noHsn: [],
  };
  const seen = new Set<string>(), group = new Map<string, Tax>(), noHsn = new Set<string>();
  const into = <T extends object>(list: (T & Tax)[], key: string, make: T, l: Tax, sign = 1): T & Tax => {
    let row = group.get(key) as (T & Tax) | undefined;
    if (!row) list.push((row = { ...make, ...zero() }));
    group.set(key, row);
    add(row, l, sign);
    return row;
  };
  for (const l of lines) {
    const t = l as unknown as Tax, sale = l.sign === 1;
    add(sale ? out.sales : out.returns, t);
    if (!seen.has(l.doc)) {
      seen.add(l.doc);
      if (sale) (out.sales.bills++, (out.sales.total += l.total), (out.sales.charges += l.charges));
      else (out.returns.notes++, (out.returns.total += l.total));
    }
    const large = !l.gstin && l.inter && l.billTotal > LARGE_B2C;
    if (l.gstin || large) {
      const list = sale ? (l.gstin ? out.b2b : out.b2cl) : l.gstin ? out.cdnr : out.cdnur;
      into(list, `d ${l.doc} ${l.rate}`, { gstin: l.gstin, name: l.name, number: l.number, day: l.day, total: l.total, place: l.place, rate: l.rate, billNumber: l.billNumber, billDay: l.billDay }, t);
    } else into(out.b2cs, `s ${l.place} ${l.inter} ${l.rate}`, { place: l.place, interState: l.inter, rate: l.rate }, t, l.sign);
    const g = l.gstin ? "B2B" : "B2C";
    const h = into(out.hsn, `h ${g} ${l.hsn} ${l.uqc} ${l.rate}`, { group: g as "B2B" | "B2C", hsn: l.hsn, uqc: l.uqc, rate: l.rate, qty: 0 }, t, l.sign);
    h.qty = Math.round((h.qty + l.sign * (l.unit === "sqft" ? sqft(l as never) : l.qty)) * 1000) / 1000;
    if (!l.hsn) noHsn.add(l.item);
  }
  out.hsn.sort((a, b) => a.group.localeCompare(b.group) || a.hsn.localeCompare(b.hsn) || a.rate - b.rate);
  out.b2cs.sort((a, b) => a.place.localeCompare(b.place) || a.rate - b.rate);
  out.noHsn = [...noHsn].sort();
  for (const [what, table, date, cancelled] of [["Invoices for outward supply", "bills", "bill_date", "count(*) filter (where status = 'cancelled')"], ["Credit notes", "credit_notes", "note_date", "0"]])
    for (const d of await ctx.tx.many(
      `select fy, (array_agg(number order by seq))[1] as from, (array_agg(number order by seq desc))[1] as to, count(*) as total, ${cancelled} as cancelled from ${table} where ${where.replace("%d", date)} group by fy`, [from]))
      out.docs.push({ what, from: d.from, to: d.to, total: d.total, cancelled: d.cancelled });
  return out;
}

type Cell = { value: string | number; type?: typeof String | typeof Number; format?: string; fontWeight?: "bold" } | null;
const rs = (paise: number): Cell => ({ value: paise / 100, type: Number, format: "#,##0.00" });
const txt = (v: string): Cell => ({ value: v, type: String });
const n = (v: number): Cell => ({ value: v, type: Number });
const place = (c: string) => txt(`${c}-${STATES[c]}`);
const rate = (bp: number) => n(bp / 100);

export async function gstFile(r: GstReport): Promise<Buffer> {
  const taxes = (t: Tax) => [rs(t.taxable), rs(t.igst), rs(t.cgst), rs(t.sgst)];
  const T = ["Taxable value", "IGST", "CGST", "SGST"];
  const sheet = (name: string, head: string[], rows: Cell[][], width = 16) => ({
    sheet: name, data: [head.map((h) => ({ value: h, type: String, fontWeight: "bold" as const })), ...rows], columns: head.map((_, i) => ({ width: i === 0 ? 26 : width })), stickyRowsCount: 1,
  });
  const net = zero();
  add(net, r.sales);
  add(net, r.returns, -1);
  const doc = (d: DocRow) => [txt(d.gstin ?? ""), txt(d.name), txt(d.number), txt(fullDay(d.day)), rs(d.total), place(d.place)];
  const book = [
    sheet("Summary", ["", "Count", "Total", ...T], [
      [txt(r.shop.name), txt(r.shop.gstin ?? "No GST number"), txt(r.month)],
      [txt("Sales"), n(r.sales.bills), rs(r.sales.total), ...taxes(r.sales)],
      [txt("Less returns (credit notes)"), n(r.returns.notes), rs(r.returns.total), ...taxes(r.returns)],
      [txt("Net"), null, rs(r.sales.total - r.returns.total), ...taxes(net)],
      ...(r.sales.charges ? [[txt("In the sales total: freight and other charges, no GST added"), null, rs(r.sales.charges)]] : []),
      ...(r.noHsn.length ? [[], [txt("Items sold without an HSN code")], ...r.noHsn.map((x) => [txt(x)])] : []),
    ]),
    sheet("B2B", ["GST number", "Name", "Bill number", "Date", "Bill total", "Place of supply", "Reverse charge", "Rate %", ...T], r.b2b.map((d) => [...doc(d), txt("N"), rate(d.rate), ...taxes(d)])),
    sheet("B2C large", ["GST number", "Name", "Bill number", "Date", "Bill total", "Place of supply", "Rate %", ...T], r.b2cl.map((d) => [...doc(d), rate(d.rate), ...taxes(d)])),
    sheet("B2C small", ["Place of supply", "Type", "Rate %", ...T], r.b2cs.map((d) => [place(d.place), txt(d.interState ? "Inter-state" : "Intra-state"), rate(d.rate), ...taxes(d)])),
    ...([["Returns, registered", r.cdnr], ["Returns, unregistered", r.cdnur]] as const).map(([name, list]) =>
      sheet(name, ["GST number", "Name", "Credit note", "Date", "Total", "Place of supply", "For bill", "Bill date", "Rate %", ...T], list.map((d) => [...doc(d), txt(d.billNumber), txt(fullDay(d.billDay)), rate(d.rate), ...taxes(d)]))),
    ...(["B2B", "B2C"] as const).map((g) =>
      sheet(`HSN ${g}`, ["HSN", "Unit", "Quantity", "Rate %", ...T], r.hsn.filter((h) => h.group === g).map((h) => [txt(h.hsn || "Missing"), txt(h.uqc), n(h.qty), rate(h.rate), ...taxes(h)]))),
    sheet("Documents", ["Document", "From", "To", "Total", "Cancelled", "Net"], r.docs.map((d) => [txt(d.what), txt(d.from), txt(d.to), n(d.total), n(d.cancelled), n(d.total - d.cancelled)])),
  ];
  return writeExcelFile(book as never).toBuffer();
}
