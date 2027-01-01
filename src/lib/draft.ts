/**
 * A bill while it is being typed. Turns what is in the boxes into amounts, with the same rules the
 * server uses. The server still works everything out again from its own prices and stock.
 */
import { calcBill, lineGross, sqft, type BillResult, type Gst, type LineInput } from "./bill-math";
import { count, sizeText, type Method } from "./labels";
import { inr, num, parseQty, parseRupees, toInput } from "./money";

type Size = { id: string; length: number | null; width: number | null; qty: number };
export type DraftItem = {
  id: string; name: string; unit: "sqft" | "each"; dimUnit: "ft" | "in" | null; word: string; allowFraction: boolean; rate: number; gstBp: number; sizes: Size[];
};
export type DraftLine = {
  key: string; productId: string;
  /** Null: made to order, nothing leaves the stock */
  stockItemId: string | null;
  /** Another size than the sheet it comes from. Length, width and sheets only matter then */
  cut: boolean; length: string; width: string; sheets: string;
  qty: string; rate: string;
};
export type DraftPay = { method: Method; amount: string; note: string };
export type DraftGst = { mode: Gst["mode"]; /** what is typed for "percent" or "amount" */ text: string };
export type DraftDelivery = { date: string; at: string; driverId: string | null; vehicle: string };
export const noDelivery: DraftDelivery = { date: "", at: "", driverId: null, vehicle: "" };
export type Draft = {
  requestId: string;
  /** The first thing asked. Null until then */
  saleType: "retail" | "wholesale" | null;
  /** Empty: today, whatever day it is when the bill is saved */
  date: string;
  customerId: string | null;
  /** Retail only: someone without an account. They cannot owe, so they pay the whole bill */
  walkIn: boolean;
  buyer: { name: string; phone: string; address: string };
  /** Only used when the customer is from another state: they took the goods at the shop */
  atShop: boolean;
  lines: DraftLine[]; gst: DraftGst; freight: string; other: { amount: string; what: string }; delivery: DraftDelivery;
  /** Empty: nothing now, all on credit. An empty amount means "the rest" */
  pay: DraftPay[];
  /** They paid one of our suppliers directly. An empty amount means all of the bill */
  supplier: { id: string | null; text: string; amount: string; note: string } | null;
  note: string; copiedFrom: string | null; heldId: string | null; approvalId: string | null;
};

export const emptyDraft = (requestId: string): Draft => ({
  requestId, saleType: null, date: "", customerId: null, walkIn: false, buyer: { name: "", phone: "", address: "" }, atShop: false, lines: [], gst: { mode: "item", text: "" }, freight: "", other: { amount: "", what: "" }, delivery: noDelivery, pay: [], supplier: null,
  note: "", copiedFrom: null, heldId: null, approvalId: null,
});
/** How they pay. Credit unless something else is chosen, and cash for a walk-in. */
export const payOf = (d: Draft): DraftPay[] => (d.walkIn && !d.pay.length ? [{ method: "cash", amount: "", note: "" }] : d.pay);

export const newLine = (key: string, item: DraftItem, size: Size | null, qty = "1"): DraftLine => ({
  key, productId: item.id, stockItemId: size?.id ?? null, cut: !size, length: "", width: "", sheets: "", qty, rate: toInput(item.rate),
});

/** Reads the GST boxes. `of` is the value of the goods. */
export function readGst(g: DraftGst, of: number): { gst: Gst | null; problem: string } {
  if (g.mode === "item" || g.mode === "none") return { gst: { mode: g.mode, value: 0 }, problem: "" };
  const value = parseRupees(g.text.replace("%", "")); // "2.5" -> 250, which is also 2.5% in hundredths of a percent
  if (value === null) return { gst: null, problem: g.mode === "percent" ? "Enter the GST rate" : "Enter the GST amount" };
  if (g.mode === "percent" ? value > 4000 : value > of) return { gst: null, problem: g.mode === "percent" ? "GST is at most 40%" : "The GST is more than the goods" };
  return { gst: { mode: g.mode, value }, problem: "" };
}

/** A bill kept from before discounts went away. True when it had one, so the person can check the prices. */
export function hadDiscount(d: Record<string, unknown>): boolean {
  const typed = (x: unknown) => !!Number((x as { discount?: string } | null)?.discount);
  return typed(d) || (Array.isArray(d.lines) && d.lines.some(typed));
}
/** Puts an older held bill in today's shape. */
export function readDraft(old: Record<string, unknown>, requestId: string): Draft {
  const without = (x: object) => Object.fromEntries(Object.entries(x).filter(([k]) => !["discount", "pct", "onCredit"].includes(k)));
  const d = { ...emptyDraft(requestId), ...without(old) } as Draft;
  // Before walk-ins were chosen by name, a retail bill without a customer was one
  return { ...d, walkIn: typeof old.walkIn === "boolean" ? old.walkIn : d.saleType === "retail" && !d.customerId, lines: d.lines.map((l) => without(l) as DraftLine) };
}

/** How many whole sheets a cut size needs, laid out in a simple grid. The person can type another number. */
export function sheetsFor(from: { length: number | null; width: number | null }, l: number, w: number, qty: number): number {
  const fit = (a: number, b: number) => Math.floor(from.length! / a + 1e-9) * Math.floor(from.width! / b + 1e-9);
  const each = Math.max(fit(l, w), fit(w, l));
  return each ? Math.ceil(qty / each) : 0;
}

export type WorkedLine = {
  line: DraftLine; item: DraftItem | null; size: Size | null; qty: number; rate: number; net: number; stockQty: number;
  math: LineInput | null; sizeText: string; detail: string; problem: string; short: string;
};
export type Worked = {
  lines: WorkedLine[]; ready: boolean; bill: BillResult | null; gst: Gst | null; gstProblem: string; freight: number; other: number; chargeProblem: string;
  /** What each way in `payOf` comes to, and the same without the empty ones */
  typedPays: number[]; pays: { method: Method; amount: number; note: string }[]; payProblem: string;
  /** The part that went straight to a supplier */
  toSupplier: number; paid: number; credit: number; change: number;
};

function workLine(line: DraftLine, item: DraftItem | null): WorkedLine {
  const out: WorkedLine = { line, item, size: null, qty: 0, rate: 0, net: 0, stockQty: 0, math: null, sizeText: "", detail: "", problem: "", short: "" };
  const bad = (problem: string) => ({ ...out, problem });
  if (!item) return bad("This item is no longer on the list. Remove it");
  out.size = item.sizes.find((s) => s.id === line.stockItemId) ?? null;
  if (line.stockItemId && !out.size) return bad("This size is no longer on the list. Remove it");
  const cut = item.unit === "sqft" && line.cut;
  const length = cut ? parseQty(line.length) : (out.size?.length ?? null), width = cut ? parseQty(line.width) : (out.size?.width ?? null);
  out.sizeText = length && width ? sizeText({ length, width }, item.dimUnit) : "";
  if (item.unit === "sqft" && (!length || !width)) return bad("Enter the size");
  const qty = parseQty(line.qty);
  if (!qty) return bad("Enter how many");
  if (!item.allowFraction && !Number.isInteger(qty)) return bad("Use a whole number");
  out.qty = qty;
  out.stockQty = qty;
  if (cut) {
    out.stockQty = out.size ? (line.sheets ? (parseQty(line.sheets) ?? 0) : sheetsFor(out.size, length!, width!, qty)) : 0;
    if (out.size && !out.stockQty) return bad(line.sheets ? `Enter how many full ${item.word}s this is cut from` : `This is larger than a ${sizeText(out.size, item.dimUnit)} ${item.word}`);
    if (out.size && (!Number.isInteger(out.stockQty) || length! * width! * qty > out.size.length! * out.size.width! * out.stockQty + 1e-9))
      return bad(`${count(out.stockQty, item.word)} of ${sizeText(out.size, item.dimUnit)} is not enough for this`);
  }
  out.detail = item.unit === "sqft" ? `${num(sqft({ dimUnit: item.dimUnit, length, width, qty }))} sq ft` : "";
  const rate = parseRupees(line.rate);
  if (rate === null) return bad("Check the price");
  out.rate = rate;
  out.math = { unit: item.unit, dimUnit: item.dimUnit, length, width, qty, rate, listRate: item.rate, discount: 0, gstBp: item.gstBp };
  out.net = lineGross(out.math, rate);
  return out;
}

export function workOut(d: Draft, items: Map<string, DraftItem>, interState: boolean): Worked {
  const lines = d.lines.map((l) => workLine(l, items.get(l.productId) ?? null));
  // Lines that share a size share its stock
  const need = new Map<string, number>();
  for (const l of lines) {
    if (!l.size || l.problem) continue;
    const n = (need.get(l.size.id) ?? 0) + l.stockQty;
    need.set(l.size.id, n);
    if (n > l.size.qty) l.short = l.size.qty > 0 ? `Only ${count(l.size.qty, l.item!.word)} in stock` : "None in stock";
  }
  const linesOk = lines.length > 0 && lines.every((l) => !l.problem);
  const net = lines.reduce((a, l) => a + l.net, 0);
  const { gst, problem: gstProblem } = readGst(d.gst, net);
  const good = lines.filter((l) => !l.problem);
  const charge = (t: string) => (t.trim() ? parseRupees(t) : 0), freight = charge(d.freight), other = charge(d.other.amount);
  const chargeProblem = freight === null || other === null ? "Check the freight or other charge" : other && !d.other.what.trim() ? "Write what the other charge is for" : "";
  const bill = good.length ? calcBill({ lines: good.map((l) => l.math!), billDiscount: 0, interState, gst: gst ?? { mode: "none", value: 0 }, charges: (freight ?? 0) + (other ?? 0) }) : null;
  const total = bill?.total ?? 0;

  let payProblem = "";
  const direct = d.supplier && (d.supplier.amount.trim() ? parseRupees(d.supplier.amount) : total), toSupplier = direct ?? 0;
  const pay = payOf(d), typed = pay.map((p) => {
    if (!p.amount.trim()) return null;
    const v = parseRupees(p.amount);
    if (v === null) payProblem = "Check the amount";
    return v ?? 0;
  });
  let rest = Math.max(0, total - toSupplier - typed.reduce((a: number, v) => a + (v ?? 0), 0));
  const all = pay.map((p, i) => {
    let amount = typed[i];
    if (amount === null) [amount, rest] = [rest, 0];
    return { method: p.method, amount, note: p.note };
  });
  const got = toSupplier + all.reduce((a, p) => a + p.amount, 0), change = Math.max(0, got - Math.max(total, toSupplier)); // only cash is given back
  if (d.supplier && !d.supplier.id) payProblem = "Choose the supplier from the list";
  else if (d.supplier && (direct === null || (!direct && total))) payProblem = "Enter the amount the supplier got";
  else if (toSupplier > total) payProblem = "This is more than the bill";
  if (!payProblem && change > all.filter((p) => p.method === "cash").reduce((a, p) => a + p.amount, 0)) payProblem = "This is more than the bill";
  const credit = Math.max(0, total - got);
  if (!payProblem && d.walkIn && credit) payProblem = `A walk-in pays in full. Take ${inr(credit)} more, or choose a saved customer`;
  return {
    lines, ready: linesOk && !gstProblem && !chargeProblem, bill, gst, gstProblem, freight: freight ?? 0, other: other ?? 0, chargeProblem, typedPays: all.map((p) => p.amount), pays: all.filter((p) => p.amount > 0), payProblem, toSupplier,
    paid: got - change, credit, change,
  };
}

/** What the server is sent. */
export const toBill = (d: Draft, w: Worked, placeState: string | null) => ({
  requestId: d.requestId, saleType: d.saleType!, billDate: d.date || null, customerId: d.customerId, buyer: d.buyer, placeState,
  lines: w.lines.map((l) => ({
    productId: l.line.productId, stockItemId: l.line.stockItemId, stockQty: l.math!.unit === "sqft" && l.line.cut && l.size ? l.stockQty : null,
    length: l.math!.unit === "sqft" && l.line.cut ? l.math!.length : null, width: l.math!.unit === "sqft" && l.line.cut ? l.math!.width : null,
    qty: l.qty, rate: l.rate,
  })),
  gst: w.gst!, freight: w.freight, other: { amount: w.other, what: w.other ? d.other.what : "" }, delivery: { date: d.delivery.date || null, at: d.delivery.at, driverId: d.delivery.driverId, vehicle: d.delivery.vehicle }, payments: w.pays, supplierPaid: d.supplier?.id && w.toSupplier ? { supplierId: d.supplier.id, amount: w.toSupplier, note: d.supplier.note } : null, note: d.note, copiedFrom: d.copiedFrom, heldId: d.heldId, approvalId: d.approvalId,
});
