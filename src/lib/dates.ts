/** Dates are "YYYY-MM-DD" in India time. The server may run in any time zone. */
const IST = "Asia/Kolkata";

export function dayOf(at: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: IST, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}
export const today = () => dayOf(new Date());

/** Financial year, April to March: "2027-03-31" -> "26-27". */
export function fyOf(day: string): string {
  const [y, m] = day.split("-").map(Number);
  const start = m >= 4 ? y : y - 1;
  const two = (n: number) => String(n % 100).padStart(2, "0");
  return `${two(start)}-${two(start + 1)}`;
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86_400_000);
}
export function addDays(day: string, n: number): string {
  return new Date(Date.parse(day + "T00:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);
}

export function isDay(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z")) && addDays(s, 0) === s;
}

/** "26 Dec 2026", or "26 Dec" when it is this year. */
export function showDay(day: string, now = today()): string {
  const opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", timeZone: "UTC" };
  if (day.slice(0, 4) !== now.slice(0, 4)) opts.year = "numeric";
  return new Date(day + "T00:00:00Z").toLocaleDateString("en-GB", opts);
}
export const fullDay = (day: string) =>
  new Date(day + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function showTime(at: string | Date): string {
  return new Date(at).toLocaleString("en-GB", { timeZone: IST, day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
}
/** "11:10 am" */
export const showClock = (at: string | Date) => new Date(at).toLocaleString("en-GB", { timeZone: IST, hour: "numeric", minute: "2-digit", hour12: true });
