import "server-only";
import { addDays } from "@/lib/dates";
import type { Ctx } from "./context";
import type { Tx } from "./db";

/** Everything that goes in or out of the cash drawer: payments, and what is written in under Add entry. */
const MOVES = `(select paid_on as day, cancelled_on, direction, amount from payments where method = 'cash'
  union all select day, cancelled_on, direction, amount from cash_entries where method = 'cash') m`;

/** Cash in less cash out, from one day to another. What was cancelled counts on its day and is taken back on the day it was cancelled. */
export async function cashMoved(tx: Tx, from: string, to = from): Promise<number> {
  return (await tx.one<{ n: number }>(
    `select coalesce(sum(case when direction = 'in' then amount else -amount end * ((day between $1 and $2)::int - coalesce((cancelled_on between $1 and $2)::int, 0))), 0)::bigint as n
       from ${MOVES} where day between $1 and $2 or cancelled_on between $1 and $2`, [from, to])).n;
}

export type Closing = { openingCash: number; expected: number; counted: number; left: number; note: string; by: string; /** Null: closed before there was a summary to check */ entries: number | null; unchecked: number | null };
/** What a day starts with: what was left at the last closing, and cash that moved on days nobody closed since. */
export async function dayStart(ctx: Ctx, d: string) {
  const closing = await ctx.tx.maybe<Closing>(
    `select opening_cash as "openingCash", expected, counted, left_in_drawer as left, d.note, u.name as by, entries, unchecked from day_closings d join users u on u.id = d.closed_by where day = $1`, [d]);
  const before = await ctx.tx.maybe<{ left: number; day: string }>("select left_in_drawer as left, day from day_closings where day < $1 order by day desc limit 1", [d]);
  const start = closing?.openingCash ?? (before ? Math.max(0, before.left + (await cashMoved(ctx.tx, addDays(before.day, 1), addDays(d, -1)))) : 0);
  return { closing, start, /** False: nobody has closed a day yet, so what was in the drawer is not known */ known: !!before || !!closing, since: before?.day ?? null };
}

/** Cash at home is still the shop's. `day`: as it was at the end of that day. */
export const cashAtHome = async (ctx: Ctx, day: string | null = null) => (await ctx.tx.one<{ n: number }>(
  `select coalesce(sum(case when direction = 'out' then amount else -amount end), 0)::bigint as n from cash_entries
    where kind = 'home' and case when $1::date is null then status = 'ok' else day <= $1 and (cancelled_on is null or cancelled_on > $1) end`, [day])).n;

/** What is left of the advances of each person, after what salaries have cut. */
export const ADVANCE = `(select coalesce(sum(case kind when 'advance' then amount else -cut end), 0)::bigint from cash_entries where staff_id = s.id and status = 'ok')`;
