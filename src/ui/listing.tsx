import Form from "next/form";
import Link from "next/link";
import type { ReactNode } from "react";
import { addDays, isDay, showDay } from "@/lib/dates";
import { SearchBox } from "./bits";
import { Icon } from "./icons";

type Params = Record<string, string | string[] | undefined>;
/** What a list page is asked for: a search, a day and a page. Searching looks through all days, unless an earlier day is chosen too. */
export function readListing(p: Params, today: string, byDay = true) {
  const q = String(p.q ?? "").trim(), typed = isDay(String(p.day ?? "")) ? String(p.day) : "", page = Math.max(0, Math.trunc(Number(p.page)) || 0);
  return { q, page, day: q && typed === today ? "" : typed || (q || !byDay ? "" : today) };
}

export type Listing = ReturnType<typeof readListing>;

/** Search box and date on top of the list at `path`. `keep` stays in the address, such as retail or wholesale. */
export const Finder = ({ path, label, q, day, today, keep = {} }: { path: string; label: string; q: string; day: string; today: string; keep?: Record<string, string> }) => (
  <Form action={path} prefetch={false} className="flex flex-wrap items-end gap-2.5">
    <div className="min-w-0 flex-1 max-md:min-w-full"><SearchBox label={label} name="q" defaultValue={q} key={`q${q}`} /></div>
    <label className="max-md:flex-1 md:w-48"><span className="sr-only">Date</span><input key={`d${day}`} className="field md:min-h-[58px]" type="date" name="day" defaultValue={day} max={today} /></label>
    {Object.entries(keep).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
    <button className="btn min-h-[52px] md:min-h-[58px]">Show</button>
  </Form>
);

const link = (path: string, p: Record<string, string>) => {
  const s = new URLSearchParams(Object.entries(p).filter(([, v]) => v)).toString();
  return s ? `${path}?${s}` : path;
};
export const DayButtons = ({ path, day, today, keep = {} }: { path: string; day: string; today: string; keep?: Record<string, string> }) => (
  <>
    <Link className="btn" href={link(path, { ...keep, day: addDays(day, -1) })}><Icon name="back" size={19} />Day before</Link>
    {day < today && <Link className="btn" href={link(path, { ...keep, day: addDays(day, 1) === today ? "" : addDays(day, 1) })}>Next day<Icon name="next" size={18} weight={2.2} /></Link>}
  </>
);

export const Pages = ({ path, page, more, keep }: { path: string; page: number; more: boolean; keep: Record<string, string> }) => (
  <div className="flex gap-2.5 empty:hidden">
    {page > 0 && <Link className="btn" href={link(path, { ...keep, page: String(page - 1) })}><Icon name="back" size={19} />Newer</Link>}
    {more && <Link className="btn" href={link(path, { ...keep, page: String(page + 1) })}>Older<Icon name="next" size={18} weight={2.2} /></Link>}
  </div>
);

/** What a list shows: today, another day, or what was searched for. With the figures of the day, and the days before and after. */
export const DayHead = ({ path, q, day, today, keep = {}, children }: { path: string; q: string; day: string; today: string; keep?: Record<string, string>; children?: ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-3">
    <div>
      <h2>{q ? `Found${day ? ` on ${showDay(day, today)}` : " in all days"}` : day === today ? "Today" : showDay(day, today)}</h2>
      {children}
    </div>
    {day && <div className="flex gap-2"><DayButtons path={path} day={day} today={today} keep={{ q, ...keep }} /></div>}
  </div>
);

/** Two or more pages that belong together, as chips. */
export const Chips = ({ label, items }: { label: string; items: { href: string; on?: boolean; text: ReactNode }[] }) => (
  <nav aria-label={label} className="flex flex-wrap gap-2">{items.map((i) => <Link key={i.href} className="chip" href={i.href} aria-current={i.on ? "page" : undefined}>{i.text}</Link>)}</nav>
);
export { link as pageLink };
