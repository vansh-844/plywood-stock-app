/**
 * The money rules of a bill. Used by the screen for the running total and by the server for
 * the real one, so they cannot disagree. No database, no dates, no side effects.
 *
 * Order: size x count x rate -> line discount -> share of the bill discount -> tax -> rupee rounding.
 * Tax is worked out per line in paise. Only the final total is rounded to a rupee.
 */
import { divRound } from "./money";

export type Unit = "sqft" | "each";
export type DimUnit = "ft" | "in";

export type LineInput = {
  unit: Unit;
  dimUnit: DimUnit | null;
  length: number | null;
  width: number | null;
  qty: number;
  /** paise per sq ft or each, before tax */
  rate: number;
  /** the product's normal rate. A lower rate counts as a discount for the worker's limit */
  listRate: number;
  discount: number;
  gstBp: number;
};

export type LineResult = {
  gross: number;
  discount: number;
  billDiscount: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
};

export type BillResult = {
  lines: LineResult[];
  gross: number;
  lineDiscount: number;
  billDiscount: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  total: number;
  /** everything given away against normal rates, in hundredths of a percent, rounded up */
  discountBp: number;
};

const hundredths = (n: number) => BigInt(Math.round(n * 100));
const thousandths = (n: number) => BigInt(Math.round(n * 1000));

export function lineGross(l: Pick<LineInput, "unit" | "dimUnit" | "length" | "width" | "qty">, rate: number): number {
  const qty = thousandths(l.qty);
  if (l.unit === "each") return Number(divRound(BigInt(rate) * qty, 1000n));
  const perSqFt = l.dimUnit === "in" ? 144n : 1n;
  const area = hundredths(l.length ?? 0) * hundredths(l.width ?? 0);
  return Number(divRound(BigInt(rate) * qty * area, 1000n * 10_000n * perSqFt));
}

/** Square feet for show, and for the quantity on the GST file. */
export function sqft(l: { dimUnit: DimUnit | string | null; length: number | null; width: number | null; qty: number }): number {
  const one = ((l.length ?? 0) * (l.width ?? 0)) / (l.dimUnit === "in" ? 144 : 1);
  return Math.round(one * l.qty * 1000) / 1000;
}

/** Splits an amount across weights so the parts add up exactly. */
export function split(amount: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) return weights.map(() => 0);
  const parts = weights.map((w) => (BigInt(amount) * BigInt(w)) / BigInt(sum));
  const rest = weights.map((w, i) => ({ i, r: (BigInt(amount) * BigInt(w)) % BigInt(sum) }));
  let left = BigInt(amount) - parts.reduce((a, b) => a + b, 0n);
  rest.sort((a, b) => (a.r === b.r ? a.i - b.i : a.r < b.r ? 1 : -1));
  for (const { i } of rest) {
    if (left <= 0n) break;
    parts[i] += 1n;
    left -= 1n;
  }
  return parts.map(Number);
}

export function taxOn(taxable: number, gstBp: number, interState: boolean) {
  const t = BigInt(taxable) * BigInt(gstBp);
  if (interState) return { cgst: 0, sgst: 0, igst: Number(divRound(t, 10_000n)) };
  const half = Number(divRound(t, 20_000n));
  return { cgst: half, sgst: half, igst: 0 };
}

export function toRupee(paise: number): number {
  return Math.floor((paise + 50) / 100) * 100;
}

const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);

/** Throws only on a discount larger than what it is taken from. */
export function calcBill(input: { lines: LineInput[]; billDiscount: number; interState: boolean }): BillResult {
  const gross = input.lines.map((l) => lineGross(l, l.rate));
  const net = input.lines.map((l, i) => {
    if (l.discount > gross[i]) throw new RangeError("line discount");
    return gross[i] - l.discount;
  });
  if (input.billDiscount > sum(net, (x) => x)) throw new RangeError("bill discount");
  const shares = split(input.billDiscount, net);

  const lines = input.lines.map((l, i): LineResult => {
    const taxable = net[i] - shares[i];
    return { gross: gross[i], discount: l.discount, billDiscount: shares[i], taxable, ...taxOn(taxable, l.gstBp, input.interState) };
  });

  const t = {
    gross: sum(lines, (l) => l.gross),
    lineDiscount: sum(lines, (l) => l.discount),
    billDiscount: input.billDiscount,
    taxable: sum(lines, (l) => l.taxable),
    cgst: sum(lines, (l) => l.cgst),
    sgst: sum(lines, (l) => l.sgst),
    igst: sum(lines, (l) => l.igst),
  };
  const exact = t.taxable + t.cgst + t.sgst + t.igst;
  const total = toRupee(exact);

  // Against normal rates. Charging more on one line does not hide a cut on another.
  const list = input.lines.map((l) => lineGross(l, l.listRate));
  const base = sum(list.map((x, i) => Math.max(x, gross[i])), (x) => x);
  const given = sum(list.map((x, i) => Math.max(0, x - gross[i])), (x) => x) + t.lineDiscount + t.billDiscount;
  const discountBp = base ? Math.ceil((given * 10_000) / base) : 0;

  return { lines, ...t, roundOff: total - exact, total, discountBp };
}

/** Value of returning `qty` more when `before` already came back. A full return adds up exactly. */
export function returnShare(amount: number, sold: number, before: number, qty: number): number {
  const upTo = (q: number) => Number(divRound(BigInt(amount) * thousandths(q), thousandths(sold)));
  return upTo(before + qty) - upTo(before);
}
