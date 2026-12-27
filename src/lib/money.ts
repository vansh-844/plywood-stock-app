/** Money is always whole paise in a number. ₹1 = 100. Never do arithmetic on rupees. */

/** "1,200.50" -> 120050. Empty or not a valid amount -> null. Never rounds: 3 decimals is a mistake. */
export function parseRupees(text: string): number | null {
  const t = text.replace(/[₹,\s]/g, "");
  if (!/^(\d+\.?\d{0,2}|\.\d{1,2})$/.test(t)) return null;
  const [r, p = ""] = t.split(".");
  const paise = Number(r || "0") * 100 + Number((p + "00").slice(0, 2));
  return paise <= MAX_PAISE ? paise : null;
}

/** ₹100 crore. Far above any real amount, and safe for exact arithmetic. */
export const MAX_PAISE = 100_000_000_000;

/** 120050 -> "1,200.50" and 120000 -> "1,200". */
export function rupees(paise: number, alwaysPaise = false): string {
  const abs = Math.abs(paise);
  const whole = Math.floor(abs / 100).toLocaleString("en-IN");
  const rest = abs % 100;
  return (paise < 0 ? "-" : "") + whole + (rest || alwaysPaise ? "." + String(rest).padStart(2, "0") : "");
}

export const inr = (paise: number) => (paise < 0 ? "-₹" : "₹") + rupees(Math.abs(paise));

/** For putting an amount back into a text box. */
export const toInput = (paise: number) => (paise ? rupees(paise).replace(/,/g, "") : "");

/** a / b rounded to the nearest whole, halves up. For amounts of zero or more. */
export function divRound(a: bigint, b: bigint): bigint {
  return (2n * a + b) / (2n * b);
}

/** Quantities and sizes have at most 3 decimals. Trailing zeros are dropped. */
export function num(n: number): string {
  return n.toLocaleString("en-IN", { maximumFractionDigits: 3 });
}

export function parseQty(text: string): number | null {
  const t = text.replace(/[,\s]/g, "");
  if (!/^(\d{1,7}(\.\d{0,3})?|\.\d{1,3})$/.test(t)) return null;
  return Number(t);
}
