/** The dates, groups and comparisons of the owner's reports. No database. */
import { addDays, daysBetween, fyOf, isDay, showDay } from "./dates";
import { count } from "./labels";
import { inr } from "./money";

export type Range = { from: string; to: string };
export const STEPS = ["day", "month", "year"] as const;
export type Step = (typeof STEPS)[number];
/** Longer than this, days are too many to look at */
export const MAX_DAYS = 800;

export const lengthOf = (r: Range) => daysBetween(r.from, r.to) + 1;

/** Exactly one year, ending on this day: 1 Jan to 31 Dec, or 12 Mar 2026 to 11 Mar 2027. */
export function yearTo(day: string): Range {
  const back = `${Number(day.slice(0, 4)) - 1}${day.slice(4)}`;
  // 29 February has no day a year before
  return { from: addDays(isDay(back) ? back : `${back.slice(0, 5)}02-28`, 1), to: day };
}

/** What the address asks for. Anything that is not a date falls back to one year, dates the wrong way round are turned, and no report looks ahead. */
export function readRange(from: unknown, to: unknown, today: string): Range {
  const ok = (d: unknown): d is string => typeof d === "string" && isDay(d) && d >= "2000-01-01";
  if (!ok(from) && !ok(to)) return yearTo(today);
  const end = ok(to) && to <= today ? to : today, start = ok(from) ? from : yearTo(end).from;
  return start <= end ? { from: start, to: end } : { from: end, to: start < today ? start : today };
}

/** The same number of days, just before. */
export const before = (r: Range): Range => ({ from: addDays(r.from, -lengthOf(r)), to: addDays(r.from, -1) });

/** A short range opens by day, others by month. */
export function readStep(s: unknown, r: Range): Step {
  const asked = STEPS.find((x) => x === s) ?? (lengthOf(r) <= 62 ? "day" : "month");
  return asked === "day" && lengthOf(r) > MAX_DAYS ? "month" : asked;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const keyOf = (day: string, by: Step) => (by === "day" ? day : by === "month" ? day.slice(0, 7) : fyOf(day));
/** A year is April to March, as on the bill numbers. */
export function nameOf(key: string, by: Step): string {
  if (by === "year") return `20${key}`;
  if (by === "month") return `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
  return showDay(key, "");
}
/** For the line under the bars, where there is little room. */
export const shortName = (key: string, by: Step) => (by === "year" ? key : by === "month" ? `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(2, 4)}` : showDay(key, key));

export type Group = { key: string; /** false: the range starts or ends inside it, so it cannot be compared */ whole: boolean };
/** Every day, month or year of the range in order, those without a sale too. */
export function groups(r: Range, by: Step): Group[] {
  const out: Group[] = [];
  for (let d = r.from, first = true; d <= r.to; first = false) {
    const y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7));
    const next = by === "day" ? addDays(d, 1) : by === "month" ? (m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`) : `${m >= 4 ? y + 1 : y}-04-01`;
    const starts = !first || by === "day" || (by === "month" ? d.endsWith("-01") : d.endsWith("-04-01"));
    out.push({ key: keyOf(d, by), whole: starts && addDays(next, -1) <= r.to });
    d = next;
  }
  return out;
}

/** The change in whole percent. Null when there was nothing to compare with. */
export const change = (now: number, was: number): number | null => (was > 0 ? Math.round(((now - was) / was) * 100) : null);
export const changeText = (pc: number) => (pc === 0 ? "No change" : `${Math.abs(pc).toLocaleString("en-IN")}% ${pc > 0 ? "more" : "less"}`);

/** "sqft" is an area. Every other unit is the word it is counted by: sheet, piece, kg. */
export const unitName = (u: string) => (u === "sqft" ? "sq ft" : count(2, u).replace(/^2 /, ""));

/** ₹1.2 lakh and ₹3.4 crore: for the side of a chart, never for an exact amount. */
export function roughly(paise: number): string {
  const r = Math.abs(paise) / 100, sign = paise < 0 ? "-" : "", show = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: n < 10 ? 1 : 0 });
  return sign + "₹" + (r >= 1e7 ? `${show(r / 1e7)} crore` : r >= 1e5 ? `${show(r / 1e5)} lakh` : show(r));
}

/** Whole rupees. Reports add up many bills, and paise there only make the numbers long. */
export const whole = (paise: number) => inr(Math.sign(paise) * Math.round(Math.abs(paise) / 100) * 100 || 0);

/** A round number at or above n, for the top of a chart. */
export function roundUp(n: number): number {
  if (n <= 0) return 1;
  const ten = 10 ** Math.floor(Math.log10(n));
  return [1, 2, 2.5, 5, 10].map((x) => x * ten).find((x) => x >= n * 0.9999)!;
}

export const GAP = 14;
/**
 * For how many days the shop has been making bills without a long break, up to today. `days` are days with a bill, newest first.
 * What sells how fast can only be said after a while of real bills: right after old data came in, everything would look unsold.
 */
export function billingFor(days: string[], today: string): number {
  let start = today;
  for (const d of days) {
    if (daysBetween(d, start) > GAP) break;
    start = d;
  }
  return days.length && start !== today ? daysBetween(start, today) + 1 : days[0] === today ? 1 : 0;
}
