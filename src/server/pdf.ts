import "server-only";
import path from "node:path";
import PDFDocument from "pdfkit";
import { sqft } from "@/lib/bill-math";
import { fullDay } from "@/lib/dates";
import { STATES } from "@/lib/gst";
import { count, METHOD_NAME, pct, phoneText, sizeText } from "@/lib/labels";
import { inr, num, rupees } from "@/lib/money";
import { amountInWords } from "@/lib/words";
import type { account, Bill, BillLine, creditNote, PaymentRow, Shop } from "./queries";

/** One A4 layout for printing and for sending. Hind covers English, Hindi and the rupee sign. */
const FONT = (w: string) => path.join(process.cwd(), "assets/fonts", `Hind-${w}.ttf`);
const L = 36, R = 559, W = R - L, BOTTOM = 800;
const INK = "#14213D", SOFT = "#4A5672", LINE = "#C3CCDC", BAND = "#EEF2F9";
type Doc = InstanceType<typeof PDFDocument>;
type Col = { head: string; w: number; right?: boolean };

async function make(title: string, draw: (d: Doc) => void): Promise<Buffer> {
  const d = new PDFDocument({ size: "A4", margins: { top: 34, left: L, right: 595 - R, bottom: 0 }, bufferPages: true, font: FONT("Regular"), info: { Title: title } });
  const parts: Buffer[] = [];
  const done = new Promise<Buffer>((ok, no) => d.on("data", (b: Buffer) => parts.push(b)).on("end", () => ok(Buffer.concat(parts))).on("error", no));
  d.registerFont("r", FONT("Regular")).registerFont("b", FONT("SemiBold")).font("r").fontSize(9).fillColor(INK);
  draw(d);
  const { count: pages } = d.bufferedPageRange();
  if (pages > 1)
    for (let i = 0; i < pages; i++) {
      d.switchToPage(i);
      d.font("r").fontSize(8).fillColor(SOFT).text(`${title}, page ${i + 1} of ${pages}`, L, 815, { width: W, align: "right", lineBreak: false });
    }
  d.end();
  return done;
}

const rule = (d: Doc, y: number, color = LINE) => d.moveTo(L, y).lineTo(R, y).lineWidth(0.7).strokeColor(color).stroke();
function room(d: Doc, need: number) {
  if (d.y + need > BOTTOM) d.addPage();
}

function head(d: Doc, shop: Shop, title: string, facts: [string, string][]) {
  const top = 34;
  d.font("b").fontSize(17).text(shop.name, L, top, { width: 320 });
  d.font("r").fontSize(9).fillColor(SOFT);
  if (shop.address) d.text(shop.address, { width: 300 });
  if (shop.phone) d.text(`Phone ${phoneText(shop.phone)}`, { width: 300 });
  d.fillColor(INK).font("b").text(shop.gstin ? `GSTIN ${shop.gstin}` : "", { width: 300 });
  const left = d.y;
  d.font("b").fontSize(13).text(title, 360, top + 2, { width: R - 360, align: "right" });
  let y = top + 24;
  for (const [k, v] of facts) {
    d.font("r").fontSize(9).fillColor(SOFT).text(k, 360, y, { width: 90 });
    d.font("b").fillColor(INK).text(v, 440, y, { width: R - 440, align: "right" });
    y = Math.max(d.y, y + 13);
  }
  d.y = Math.max(left, y) + 8;
  rule(d, d.y, INK);
  d.y += 8;
}

function table(d: Doc, cols: Col[], rows: (string | [string, string])[][], bold: number[] = []) {
  const xs = cols.map((_, i) => L + cols.slice(0, i).reduce((a, c) => a + c.w, 0));
  const header = () => {
    const y = d.y;
    d.rect(L, y, W, 19).fill(BAND);
    d.font("b").fontSize(8).fillColor(SOFT);
    cols.forEach((c, i) => d.text(c.head, xs[i] + 3, y + 5, { width: c.w - 6, align: c.right ? "right" : "left", lineBreak: false }));
    d.y = y + 21;
  };
  header();
  rows.forEach((r, n) => {
    const main = bold.includes(n) ? "b" : "r";
    const h = Math.max(...r.map((c, i) => {
      const [a, b] = Array.isArray(c) ? c : [c, ""];
      return d.font(main).fontSize(9).heightOfString(a || " ", { width: cols[i].w - 6 }) + (b ? d.fontSize(8).heightOfString(b, { width: cols[i].w - 6 }) : 0);
    })) + 6;
    if (d.y + h > BOTTOM) (d.addPage(), header());
    const y = d.y + 3;
    r.forEach((c, i) => {
      const [a, b] = Array.isArray(c) ? c : [c, ""];
      const o = { width: cols[i].w - 6, align: cols[i].right ? ("right" as const) : ("left" as const) };
      d.font(i === 1 && b ? "b" : main).fontSize(9).fillColor(INK).text(a, xs[i] + 3, y, o);
      if (b) d.font("r").fontSize(8).fillColor(SOFT).text(b, xs[i] + 3, d.y, o);
    });
    d.y = y - 3 + h;
    rule(d, d.y);
  });
  d.x = L;
  d.fillColor(INK);
}

function totals(d: Doc, rows: [string, string][], big: [string, string]) {
  const tall = rows.map(([k]) => Math.max(13, d.font("r").fontSize(9).heightOfString(k, { width: 120 }) + 1));
  room(d, tall.reduce((a, h) => a + h, 0) + 40);
  d.y += 6;
  for (const [i, [k, v]] of rows.entries()) {
    const y = d.y;
    d.font("r").fontSize(9).fillColor(SOFT).text(k, 340, y, { width: 120 });
    d.fillColor(INK).text(v, 460, y, { width: R - 463, align: "right" });
    d.y = y + tall[i];
  }
  const y = d.y + 3;
  d.rect(337, y - 1, R - 337, 23).fill(BAND);
  d.font("b").fontSize(12).fillColor(INK).text(big[0], 341, y + 4, { width: 110 }).text(big[1], 440, y + 4, { width: R - 443, align: "right" });
  d.y = y + 30;
}

function taxTable(d: Doc, lines: { gstBp: number; taxable: number; cgst: number; sgst: number; igst: number }[], interState: boolean) {
  const by = Map.groupBy(lines, (l) => l.gstBp);
  room(d, 24 + by.size * 18);
  const m = (n: number) => rupees(n, true);
  const sum = (ls: typeof lines, k: "taxable" | "cgst" | "sgst" | "igst") => m(ls.reduce((a, l) => a + l[k], 0));
  const w = W / (interState ? 3 : 4);
  table(d, [{ head: "Taxable value", w }, ...(interState ? [{ head: "IGST", w, right: true }] : [{ head: "CGST", w, right: true }, { head: "SGST", w, right: true }]), { head: "GST rate", w, right: true }],
    [...by].sort(([a], [b]) => a - b).map(([bp, ls]) => [sum(ls, "taxable"), ...(interState ? [`${bp / 100}%:  ${sum(ls, "igst")}`] : [`${bp / 200}%:  ${sum(ls, "cgst")}`, `${bp / 200}%:  ${sum(ls, "sgst")}`]), pct(bp)]));
}

function sign(d: Doc, shop: Shop, note: string) {
  room(d, 76);
  const y = d.y + 10;
  d.font("r").fontSize(8.5).fillColor(SOFT).text(note, L, y, { width: 310 });
  d.fillColor(INK).font("b").fontSize(9).text(`For ${shop.name}`, 350, y, { width: R - 350, align: "right" });
  d.font("r").fillColor(SOFT).text("Authorised signatory", 350, y + 46, { width: R - 350, align: "right" });
  d.fillColor(INK);
}

function party(d: Doc, title: string, b: { name: string; address: string; phone: string; gstin: string | null }, walkIn = "Cash sale") {
  d.font("r").fontSize(8).fillColor(SOFT).text(title, L, d.y);
  d.font("b").fontSize(11).fillColor(INK).text(b.name || walkIn, { width: 330 });
  d.font("r").fontSize(9);
  if (b.address) d.text(b.address, { width: 330 });
  const rest = [b.phone && `Phone ${phoneText(b.phone)}`, b.gstin && `GSTIN ${b.gstin}`].filter(Boolean).join("   ");
  if (rest) d.text(rest, { width: 330 });
  d.y += 8;
}

const describe = (l: BillLine, qty: number): [string, string] => [l.name, [sizeText(l, l.dimUnit), l.unit === "sqft" ? `${count(qty, l.word)}, ${num(sqft({ ...l, qty }))} sq ft` : ""].filter(Boolean).join(", ")];
const quantity = (l: BillLine, qty: number) => (l.unit === "sqft" ? `${num(sqft({ ...l, qty }))} sq ft` : count(qty, l.word));

/** What the party owed before this bill and owes after it, as it was that day. */
function owed(d: Doc, b: Bill) {
  if (b.balanceBefore === null || b.status !== "ok" || (!b.balanceBefore && !b.credit)) return;
  const after = b.balanceBefore + b.credit, w = W / 4;
  const say = (n: number) => (n < 0 ? `${rupees(-n, true)} advance` : rupees(n, true));
  room(d, 48);
  table(d, [{ head: "Balance before this bill", w }, { head: "Added by this bill", w, right: true }, { head: "Balance after this bill", w, right: true }, { head: "Last payment", w, right: true }],
    [[say(b.balanceBefore), rupees(b.credit, true), say(after), b.lastPaid ? [rupees(b.lastPaid, true), `on ${fullDay(b.lastPaidOn!)}`] : "None yet"]], [0]);
  d.y += 8;
}

/** `rate: false` is for whoever takes the goods: everything but the money. No rates, amounts, tax, charges, total, payments or balance. */
export function billPdf(shop: Shop, b: Bill, { rate = true } = {}): Promise<Buffer> {
  return make(`Bill ${b.number}`, (d) => {
    const plain = b.gstMode === "none";
    head(d, shop, rate && shop.gstin && !plain ? "TAX INVOICE" : "BILL", [["Bill number", b.number], ["Date", fullDay(b.day)], ...(b.saleType ? [["Sale", b.saleType === "wholesale" ? "Wholesale" : "Retail"] as [string, string]] : []),
      ...(b.deliveryDate ? [["Delivery date", fullDay(b.deliveryDate)] as [string, string]] : []), ...(plain || !rate ? [] : ([["Place of supply", `${STATES[b.placeState]} (${b.placeState})`], ["Reverse charge", "No"]] as [string, string][]))]);
    if (b.status === "cancelled") {
      d.font("b").fontSize(12).fillColor("#A33B00").text(`CANCELLED: ${b.cancelReason}`, L, d.y);
      d.y += 6;
    }
    const top = d.y;
    party(d, "Bill to", b);
    if (b.driverName || b.vehicle) {
      const left = d.y, o = { width: R - 380 };
      d.font("r").fontSize(8).fillColor(SOFT).text("Driver", 380, top, o);
      d.font("b").fontSize(11).fillColor(INK).text(b.driverName || "Not named", o).font("r").fontSize(9);
      for (const t of [b.driverPhone && `Phone ${phoneText(b.driverPhone)}`, b.vehicle && `Vehicle ${b.vehicle}`]) if (t) d.text(t, o);
      d.y = Math.max(left, d.y + 8);
    }
    if (b.deliveryAt) {
      d.font("r").fontSize(9).text(`Deliver at: ${b.deliveryAt}`, L, d.y, { width: W });
      d.y += 6;
    }
    const foot = [b.note && `Remarks: ${b.note}`, shop.billFooter].filter(Boolean).join("\n");
    if (!rate) {
      table(d, [{ head: "", w: 22 }, { head: "Item", w: 341 }, { head: "HSN", w: 60 }, { head: "Quantity", w: 100, right: true }], b.lines.map((l, i) => [String(i + 1), describe(l, l.qty), l.hsn, quantity(l, l.qty)]));
      return sign(d, shop, foot);
    }
    const off = b.lines.some((l) => l.discount + l.billDiscount > 0);
    const cols: Col[] = [{ head: "", w: 22 }, { head: "Item", w: (off ? 172 : 222) + (plain ? 35 : 0) }, { head: "HSN", w: 45 }, { head: "Quantity", w: 72, right: true }, { head: "Rate", w: 52, right: true },
      ...(off ? [{ head: "Discount", w: 50, right: true }] : []), ...(plain ? [] : [{ head: "GST", w: 35, right: true }]), { head: plain ? "Amount" : "Taxable value", w: 75, right: true }];
    table(d, cols, b.lines.map((l, i) => [String(i + 1), describe(l, l.qty), l.hsn, quantity(l, l.qty), rupees(l.rate, true), ...(off ? [rupees(l.discount + l.billDiscount, true)] : []), ...(plain ? [] : [pct(l.gstBp)]), rupees(l.taxable, true)]));
    const paid = b.payments.filter((p) => p.atSale);
    totals(d, [
      ...(off ? ([["Items", rupees(b.gross, true)], ["Discount", "-" + rupees(b.lineDiscount + b.billDiscount, true)]] as [string, string][]) : []),
      [plain ? "Goods" : "Taxable value", rupees(b.taxable, true)],
      ...((plain ? [] : b.interState ? [["IGST", rupees(b.igst, true)]] : [["CGST", rupees(b.cgst, true)], ["SGST", rupees(b.sgst, true)]]) as [string, string][]),
      ...(b.freight ? ([["Freight", rupees(b.freight, true)]] as [string, string][]) : []),
      ...(b.otherCharge ? ([[b.otherChargeFor, rupees(b.otherCharge, true)]] as [string, string][]) : []),
      ...(b.roundOff ? ([["Rounding", rupees(b.roundOff, true)]] as [string, string][]) : []),
    ], ["Total", inr(b.total)]);
    d.font("r").fontSize(9).text(amountInWords(b.total), L, d.y, { width: W });
    d.font("b").text([...paid.map((p) => `${METHOD_NAME[p.method]} ${inr(p.amount)}`), ...b.direct.map((p) => `Paid ${inr(p.amount)}`), b.credit ? `On credit ${inr(b.credit)}` : ""].filter(Boolean).join("    "), { width: W });
    d.y += 8;
    owed(d, b);
    if (!plain) taxTable(d, b.lines, b.interState);
    sign(d, shop, foot);
  });
}

export function creditNotePdf(shop: Shop, n: NonNullable<Awaited<ReturnType<typeof creditNote>>>): Promise<Buffer> {
  return make(`Credit note ${n.number}`, (d) => {
    const b = n.bill;
    head(d, shop, "CREDIT NOTE", [["Number", n.number], ["Date", fullDay(n.day)], ["For bill", b.number], ["Bill date", fullDay(b.day)], ["Place of supply", `${STATES[b.placeState]} (${b.placeState})`]]);
    party(d, "Issued to", b);
    const rows = n.items.map((i) => ({ i, l: b.lines.find((l) => l.id === i.billItemId)! }));
    table(d, [{ head: "", w: 22 }, { head: "Item returned", w: 226 }, { head: "HSN", w: 50 }, { head: "Quantity", w: 90, right: true }, { head: "GST", w: 45, right: true }, { head: "Taxable value", w: 90, right: true }],
      rows.map(({ i, l }, k) => [String(k + 1), describe(l, i.qty), l.hsn, quantity(l, i.qty), pct(l.gstBp), rupees(i.taxable, true)]));
    totals(d, [["Taxable value", rupees(n.taxable, true)], ...((b.interState ? [["IGST", rupees(n.igst, true)]] : [["CGST", rupees(n.cgst, true)], ["SGST", rupees(n.sgst, true)]]) as [string, string][]),
      ...(n.roundOff ? ([["Rounding", rupees(n.roundOff, true)]] as [string, string][]) : [])], ["Total", inr(n.total)]);
    d.font("r").fontSize(9).text(amountInWords(n.total), L, d.y, { width: W }).font("b").text(n.settle === "refund" ? "Money given back" : "Taken off what they owe", { width: W });
    d.y += 8;
    taxTable(d, rows.map(({ i, l }) => ({ ...i, gstBp: l.gstBp })), b.interState);
    sign(d, shop, n.reason);
  });
}

export function receiptPdf(shop: Shop, p: PaymentRow & { after: number | null }): Promise<Buffer> {
  const isIn = p.direction === "in";
  return make(`${isIn ? "Receipt" : "Voucher"} ${p.number ?? ""}`, (d) => {
    head(d, shop, isIn ? "RECEIPT" : "PAYMENT VOUCHER", [["Number", p.number ?? ""], ["Date", fullDay(p.day)]]);
    if (p.status === "cancelled") d.font("b").fontSize(12).fillColor("#A33B00").text(`CANCELLED: ${p.cancelReason}`, L, d.y).fillColor(INK);
    party(d, isIn ? "Received from" : "Paid to", { name: p.name, address: "", phone: "", gstin: null });
    d.font("b").fontSize(24).text(inr(p.amount), L, d.y);
    d.font("r").fontSize(10).text(amountInWords(p.amount), { width: W });
    d.text(`By ${METHOD_NAME[p.method]}${p.note ? `. ${p.note}` : ""}`, { width: W });
    sign(d, shop, "");
  });
}

export const ENTRY_NAME: Record<string, string> = { opening: "Dues on the first day", bill_cancel: "Bill cancelled", payment_cancel: "Payment cancelled", adjustment_cancel: "Direct payment or balance change cancelled" };
export function statementPdf(shop: Shop, a: NonNullable<Awaited<ReturnType<typeof account>>>, from: string, to: string): Promise<Buffer> {
  return make(`Statement ${a.customer.name}`, (d) => {
    head(d, shop, "STATEMENT", [["From", fullDay(from)], ["To", fullDay(to)]]);
    party(d, "Party", a.customer);
    const before = a.rows.filter((r) => r.day < from).at(-1)?.after ?? 0;
    const rows = a.rows.filter((r) => r.day >= from && r.day <= to);
    const end = rows.at(-1)?.after ?? before;
    const what = (r: (typeof rows)[0]) =>
      r.kind === "bill" ? `Bill ${r.billNumber}` : r.kind === "credit_note" ? `Return ${r.returnNumber}` :
      r.kind === "payment_in" ? `Paid by ${METHOD_NAME[r.method!]}${r.atSale ? `, bill ${r.billNumber}` : r.paymentNumber ? `, receipt ${r.paymentNumber}` : ""}${r.note ? `. ${r.note}` : ""}` :
      r.kind === "direct" ? `Paid directly to ${r.supplier}${r.note ? `. ${r.note}` : ""}` :
      r.kind === "change" ? `Balance changed. ${r.note}` :
      r.kind === "payment_out" ? `Money given back by ${METHOD_NAME[r.method!]}${r.note ? `. ${r.note}` : ""}` :
      [ENTRY_NAME[r.kind], r.billNumber ?? r.paymentNumber].filter(Boolean).join(" ");
    const money = (n: number) => rupees(n, true);
    table(d, [{ head: "Date", w: 68 }, { head: "Details", w: 215 }, { head: "Bills", w: 80, right: true }, { head: "Paid or taken off", w: 80, right: true }, { head: "Owes", w: 80, right: true }], [
      ["", "Owed before this", "", "", money(before)],
      ...rows.map((r) => [fullDay(r.day), what(r), r.amount > 0 ? money(r.amount) : "", r.amount < 0 ? money(-r.amount) : "", money(r.after)]),
      ["", end < 0 ? "Extra money with the shop" : "To pay", "", "", money(Math.abs(end))],
    ], [0, rows.length + 1]);
    const g = a.aged;
    if (end > 0 && end === a.customer.balance) {
      d.y += 10;
      d.font("r").fontSize(9).text([["Up to 30 days", g.b30], ["31 to 60 days", g.b60], ["61 to 90 days", g.b90], ["Over 90 days", g.older]].filter(([, n]) => n).map(([k, n]) => `${k}: ${inr(n as number)}`).join("     "), L, d.y, { width: W });
    }
    d.y += 10;
    d.fillColor(SOFT).font("r").fontSize(8.5).text(shop.billFooter, L, d.y, { width: W });
  });
}
