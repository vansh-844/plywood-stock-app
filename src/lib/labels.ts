import { num } from "./money";

export const METHODS = ["cash", "upi", "bank", "cheque"] as const;
export type Method = (typeof METHODS)[number];
export const METHOD_NAME: Record<Method, string> = { cash: "Cash", upi: "UPI", bank: "Bank", cheque: "Cheque" };

export const sizeText = (s: { length?: number | null; width?: number | null }, dimUnit: string | null) =>
  s.length == null ? "" : `${num(s.length)}×${num(s.width!)} ${dimUnit}`;

export function count(n: number, word: string): string {
  if (["kg", "metre", "litre"].includes(word)) return `${num(n)} ${word}`;
  return `${num(n)} ${n === 1 ? word : word === "box" ? "boxes" : /[^aeiou]y$/.test(word) ? word.slice(0, -1) + "ies" : word + "s"}`;
}
export const rateUnit = (unit: string, word: string) => (unit === "sqft" ? "sq ft" : word);
export const pct = (bp: number) => `${bp / 100}%`;

export const phoneText = (p: string) => (/^\d{10}$/.test(p) ? `${p.slice(0, 5)} ${p.slice(5)}` : p);

/** Everything an item can be found by. */
export const itemText = (i: { name: string; category: string; brand: string; grade: string; dimUnit: string | null; sizes: { length: number | null; width: number | null }[] }) =>
  [i.name, i.category, i.brand, i.grade, ...i.sizes.map((s) => sizeText(s, i.dimUnit))].join(" ");
