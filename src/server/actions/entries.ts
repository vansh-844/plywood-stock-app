import "server-only";
import { z } from "zod";
import { fullDay } from "@/lib/dates";
import { inr } from "@/lib/money";
import { action, isOwner, lockBusiness, log, type Ctx } from "../context";
import { UserError } from "../db";
import { ADVANCE, cashAtHome } from "../drawer";
import * as f from "../inputs";
import { entryName, summary, TABS, toCheck, type EntryKind } from "../summary";

/** What goes on the day's list besides bills and payments, and the ticks on it. */

export const isClosed = async (ctx: Ctx, day: string) => !!(await ctx.tx.maybe("select 1 as x from day_closings where day = $1", [day]));
const LINK = (day: string) => `/today?day=${day}`;
const person = (ctx: Ctx, id: string) => ctx.tx.maybe<{ id: string; name: string; active: boolean; advance: number }>(`select s.id, s.name, s.active, ${ADVANCE} as advance from staff s where s.id = $1`, [id]);

export const saveEntry = action({
  input: z.object({
    requestId: f.id, kind: z.enum(["expense", "salary", "advance", "family", "home", "bank"]),
    /** The kind of expense, or who in the family took it */
    what: f.text(60).default(""),
    staffId: f.id.nullable().default(null), /** Someone who is not on the staff list yet */ newStaff: f.text(120).default(""),
    direction: z.enum(["in", "out"]).default("out"),
    /** For a salary: the whole of it, before the advance is cut */
    amount: f.amount,
    /** The advance the screen showed as cut */
    cut: f.paise.default(0),
    method: z.enum(["cash", "upi", "bank"]).default("cash"),
    /** Null: today */
    day: f.day.nullable().default(null), note: f.text().default(""),
  }),
  async run(ctx, i) {
    const { tx, businessId: business_id } = ctx, day = i.day ?? ctx.today, pays = i.kind === "salary" || i.kind === "advance";
    if (!isOwner(ctx) && (i.kind !== "expense" || day !== ctx.today)) throw new UserError("Only the owner can enter this");
    await lockBusiness(ctx);
    const old = await tx.maybe<{ id: string }>("select id from cash_entries where request_id = $1", [i.requestId]);
    if (old) return old;
    if (day > ctx.today) throw new UserError("The date is in the future");
    if (day < "2000-01-01") throw new UserError("Check the date");
    if (day !== ctx.today && (await isClosed(ctx, day))) throw new UserError("That day is closed. Add it to today instead");
    if (i.direction === "in" && i.kind !== "home" && i.kind !== "bank") throw new UserError("Money for this only goes out");
    if (i.kind === "expense" && !i.what) throw new UserError("Choose what it was for");
    if (i.kind === "family" && !i.what) throw new UserError("Choose who took it");

    let who: { id: string; name: string; advance: number } | null = null, cut = 0;
    if (pays) {
      if (i.staffId) {
        const s = await person(ctx, i.staffId);
        if (!s?.active) throw new UserError("Choose the person again");
        who = s;
      } else {
        if (!i.newStaff) throw new UserError("Choose who");
        if (await tx.maybe("select 1 as x from staff where lower(name) = lower($1) and active", [i.newStaff])) throw new UserError(`${i.newStaff} is already on the list`);
        who = { id: await tx.insert("staff", { business_id, name: i.newStaff }), name: i.newStaff, advance: 0 };
      }
      if (i.kind === "salary") {
        cut = Math.min(who.advance, i.amount);
        if (cut !== i.cut) throw new UserError(`The advance of ${who.name} has changed. It is ${inr(who.advance)} now. Look at the amounts again`);
      }
    }
    if (i.kind === "home" && i.direction === "in") {
      const home = await cashAtHome(ctx);
      if (i.amount > home) throw new UserError(`Only ${inr(home)} is at home`);
    }
    const method = i.kind === "home" || i.kind === "bank" ? "cash" : i.method, amount = i.amount - cut;
    const id = await tx.insert("cash_entries", {
      business_id, request_id: i.requestId, kind: i.kind, what: i.kind === "expense" || i.kind === "family" ? i.what : "", staff_id: who?.id, direction: i.direction, amount, cut, method, day, note: i.note, created_by: ctx.user.id,
    });
    await log(ctx, "entry", `${entryName({ kind: i.kind, what: i.what, staff: who?.name ?? null, direction: i.direction })}, ${inr(amount)}${cut ? ` after ${inr(cut)} advance` : ""}` +
      (method === "upi" ? " by UPI" : method === "bank" ? " from the bank" : "") + (day === ctx.today ? "" : `, dated ${fullDay(day)}`) + (i.note ? `. ${i.note}` : ""), { id, link: LINK(day) });
    return { id };
  },
});

/** It stays on the list, crossed out. The owner, or whoever wrote an expense on the same day. */
export const cancelEntry = action({
  input: z.object({ id: f.id }),
  async run(ctx, { id }) {
    const { tx } = ctx;
    await lockBusiness(ctx);
    const e = await tx.maybe<{ kind: EntryKind; what: string; direction: "in" | "out"; amount: number; cut: number; day: string; status: string; created_by: string; staff_id: string | null; staff: string | null }>(
      "select e.*, s.name as staff from cash_entries e left join staff s on s.id = e.staff_id where e.id = $1", [id]);
    if (!e || (!isOwner(ctx) && e.kind !== "expense")) throw new UserError("Entry not found");
    if (e.status === "cancelled") throw new UserError("This is already cancelled");
    if (!isOwner(ctx) && (e.created_by !== ctx.user.id || e.day !== ctx.today)) throw new UserError("Only the owner can cancel this");
    if (e.kind === "advance" && (await person(ctx, e.staff_id!))!.advance < e.amount) throw new UserError("A salary has already cut this advance. Cancel the salary first");
    if (e.kind === "home" && e.direction === "out" && (await cashAtHome(ctx)) < e.amount) throw new UserError("This cash was already brought back. Cancel that entry first");
    await tx.many("update cash_entries set status = 'cancelled', cancelled_on = $2, cancelled_by = $3 where id = $1", [id, ctx.today, ctx.user.id]);
    await log(ctx, "entry_cancel", `Cancelled ${entryName(e)}, ${inr(e.amount)}${e.day === ctx.today ? "" : ` of ${fullDay(e.day)}`}`, { id, link: LINK(ctx.today) });
  },
});

/** Ticks or unticks one line of Today's summary. */
export const tickEntry = action({
  owner: true,
  input: z.object({ day: f.day, tab: z.enum(TABS), subject: f.text(120).min(1), checked: z.boolean() }),
  async run(ctx, i) {
    await lockBusiness(ctx);
    if (await isClosed(ctx, i.day)) throw new UserError("This day is closed, so its ticks are fixed");
    // Only what is on the list right now. A line that changed has a new subject, and its old tick means nothing
    if (!toCheck((await summary(ctx, i.day)).tabs[i.tab]).some((l) => l.subject === i.subject)) throw new UserError("This line has changed. Look at it again", { code: "changed" });
    await ctx.tx.many(
      `insert into day_checks (business_id, tab, subject, day, checked, checked_by) values ($1, $2, $3, $4, $5, $6)
       on conflict (business_id, tab, subject) do update set day = excluded.day, checked = excluded.checked, checked_by = excluded.checked_by, checked_at = now()`,
      [ctx.businessId, i.tab, i.subject, i.day, i.checked, ctx.user.id]);
  },
});

/** A cheque went to the bank today, or is still with us after all. One that bounced is a cancelled payment. */
export const moveCheque = action({
  owner: true,
  input: z.object({ id: f.id, to: z.enum(["bank", "hand"]) }),
  async run(ctx, { id, to }) {
    await lockBusiness(ctx);
    const p = await ctx.tx.maybe<{ amount: number; note: string; status: string; banked_on: string | null; who: string; seen: string | null }>(
      `select p.amount, p.note, p.status, p.banked_on, coalesce(c.name, s.name, nullif(b.customer_name, ''), 'a walk-in') as who, (select day from day_checks where tab = 'bank' and subject = 'p:' || p.id and checked) as seen
         from payments p left join customers c on c.id = p.customer_id left join suppliers s on s.id = p.supplier_id left join bills b on b.id = p.bill_id where p.id = $1 and p.method = 'cheque' and p.direction = 'in'`, [id]);
    if (!p) throw new UserError("Cheque not found");
    if (p.status === "cancelled") throw new UserError("This cheque was cancelled");
    if (await isClosed(ctx, ctx.today)) throw new UserError("Today is closed. Do this tomorrow");
    if (!!p.banked_on === (to === "bank")) return;
    if (to === "hand" && p.seen && (p.seen !== ctx.today || p.banked_on !== ctx.today)) throw new UserError("This cheque was already seen in the bank");
    await ctx.tx.many("update payments set banked_on = $2 where id = $1", [id, to === "bank" ? ctx.today : null]);
    // It has to be seen in the bank again if it goes there a second time
    await ctx.tx.many("update day_checks set checked = false, checked_by = $2, checked_at = now() where tab = 'bank' and subject = 'p:' || $1::text and checked", [id, ctx.user.id]);
    await log(ctx, "cheque", `Cheque${p.note ? ` ${p.note}` : ""} of ${inr(p.amount)} from ${p.who} ${to === "bank" ? "was put in the bank" : "is still with us"}`, { id, link: LINK(ctx.today) });
  },
});

/** Someone the shop pays. Workers who sign in are changed under Workers. */
export const saveStaff = action({
  owner: true,
  input: z.object({ id: f.id.nullable().default(null), name: f.name, active: z.boolean().default(true) }),
  async run(ctx, s) {
    await lockBusiness(ctx);
    if (s.active && (await ctx.tx.maybe("select 1 as x from staff where lower(name) = lower($1) and active and id is distinct from $2", [s.name, s.id]))) throw new UserError(`${s.name} is already on the list`);
    let id = s.id;
    if (id) {
      const was = await person(ctx, id);
      if (!was) throw new UserError("Person not found");
      if (!s.active && was.advance > 0) throw new UserError(`${was.name} still has ${inr(was.advance)} of advance open`);
      await ctx.tx.many("update staff set name = $2, active = $3 where id = $1", [id, s.name, s.active]);
    } else id = await ctx.tx.insert("staff", { business_id: ctx.businessId, name: s.name });
    await log(ctx, "people", `${s.id ? "Changed" : "Added"} ${s.name} on the staff list${s.active ? "" : ", no longer works here"}`, { id, link: "/settings/people" });
    return { id };
  },
});
