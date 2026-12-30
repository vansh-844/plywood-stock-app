/**
 * How old a customer's dues are.
 * Money or a return tied to a bill clears that bill first. Everything else clears the oldest dues first.
 */
import { addDays, daysBetween } from "./dates";

export type Entry = {
  date: string;
  /** above 0 raises what they owe */
  amount: number;
  billId: string | null;
  /** a cancelled payment, such as a bounced cheque. The old dues come back with their old age */
  undo?: boolean;
};
export type Due = { date: string; billId: string | null; left: number };
export type Aged = { dues: Due[]; b30: number; b60: number; b90: number; older: number; oldestDays: number };

export function ageDues(entries: Entry[], now: string): Aged {
  const debits: Due[] = [];
  const byBill = new Map<string, Due>();
  for (const e of entries.filter((e) => e.amount > 0 && !e.undo).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))) {
    const d = { date: e.date, billId: e.billId, left: e.amount };
    debits.push(d);
    if (e.billId && !byBill.has(e.billId)) byBill.set(e.billId, d);
  }
  let pool = 0;
  const forBill = new Map<Due, number>();
  for (const e of entries) {
    if (e.amount >= 0 && !e.undo) continue;
    const target = e.billId ? byBill.get(e.billId) : undefined;
    if (target) forBill.set(target, (forBill.get(target) ?? 0) - e.amount);
    else pool -= e.amount;
  }
  for (const [d, money] of forBill) {
    const used = Math.min(d.left, money);
    d.left -= used;
    pool += money - used;
  }
  for (const d of debits) {
    const used = Math.min(d.left, pool);
    d.left -= used;
    pool -= used;
  }
  const dues = debits.filter((d) => d.left > 0);
  const out: Aged = { dues, b30: 0, b60: 0, b90: 0, older: 0, oldestDays: 0 };
  for (const d of dues) {
    const age = daysBetween(d.date, now);
    out.oldestDays = Math.max(out.oldestDays, age);
    if (age <= 30) out.b30 += d.left;
    else if (age <= 60) out.b60 += d.left;
    else if (age <= 90) out.b90 += d.left;
    else out.older += d.left;
  }
  return out;
}

export type DueNow = {
  /** What should have been paid by today */
  amount: number;
  /** Days since the oldest of it was due. 0: due today */
  late: number;
  /** When the next part is due, if nothing or not all is due yet */
  next: string | null;
};
/** Splits dues into what is due today or before, and what still has time. Each due has `days` from its own date. */
export function dueNow(dues: Due[], days: number, now: string): DueNow {
  const out: DueNow = { amount: 0, late: 0, next: null };
  for (const d of dues) {
    const by = addDays(d.date, days);
    if (by > now) out.next = out.next && out.next < by ? out.next : by;
    else (out.amount += d.left, out.late = Math.max(out.late, daysBetween(by, now)));
  }
  return out;
}
/** The words for it on a list. */
export const dueText = (d: DueNow) => (!d.amount ? "" : d.late ? `${d.late} ${d.late === 1 ? "day" : "days"} late` : "due today");
