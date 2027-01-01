import "server-only";
import { addDays, showClock, showDay } from "@/lib/dates";
import { count, type Method } from "@/lib/labels";
import { inr } from "@/lib/money";
import type { Ctx } from "./context";
import { ADVANCE, cashAtHome, dayStart } from "./drawer";

/** Today's summary: everything that went through the drawer, UPI and the bank on one day, each with a tick. For the owner. */

export const TABS = ["cash", "upi", "bank"] as const;
export type Tab = (typeof TABS)[number];
export type EntryKind = "expense" | "salary" | "advance" | "family" | "home" | "bank";
export type Line = {
  id: string; name: string; sub: string; pic: "lock" | "bill" | "customers" | "truck" | "file" | "user" | "shop" | "payments" | "ret";
  /** Above 0 came in, below 0 went out */
  amount: number;
  /** What a tick is kept under. Null: nothing to check */
  subject: string | null; checked: boolean;
  /** Cancelled on the day itself: crossed out, and in no total */
  off?: boolean;
  /** Small bills under one line */
  bills?: { id: string; number: string; name: string; amount: number }[];
  /** Typed in under Add entry, and can still be cancelled */
  entry?: string;
  cheque?: { id: string; number: string; who: string; at: "hand" | "bank" };
};
export type TabList = {
  lines: Line[]; in: number; out: number;
  /** In no total: paid straight to a supplier, or from an earlier day */
  cross: Line[]; earlier: Line[];
};
export type Summary = { start: number; startKnown: boolean; drawer: number; tabs: Record<Tab, TabList> };

/** How long before the first closing a cheque can have been taken and still be asked about. A cheque is good for three months */
const CHEQUE_DAYS = 90;

type Pay = { id: string; direction: "in" | "out"; method: Method; amount: number; day: string; cancelled: string | null; note: string; at: string; banked: string | null; atSale: boolean; customer: boolean; supplier: boolean; who: string; billId: string | null; bill: string | null; saleType: string | null; ret: string | null };
const PAY = `select p.id, p.direction, p.method, p.amount, p.paid_on as day, p.cancelled_on as cancelled, p.note, p.created_at::text as at, p.banked_on as banked, p.at_sale as "atSale", p.customer_id is not null as customer,
    p.supplier_id is not null as supplier, coalesce(c.name, s.name, nullif(b.customer_name, ''), 'Walk-in') as who, b.id as "billId", b.number as bill, b.sale_type as "saleType", coalesce(n.number, r.number) as ret
  from payments p left join customers c on c.id = p.customer_id left join suppliers s on s.id = p.supplier_id left join bills b on b.id = p.bill_id
    left join credit_notes n on n.id = p.credit_note_id left join purchase_returns r on r.id = p.purchase_return_id`;
type Entry = { id: string; kind: EntryKind; what: string; staff: string | null; direction: "in" | "out"; amount: number; cut: number; method: "cash" | "upi" | "bank"; day: string; cancelled: string | null; note: string; at: string; by: string };
const ENTRY = `select e.id, e.kind, e.what, s.name as staff, e.direction, e.amount, e.cut, e.method, e.day, e.cancelled_on as cancelled, e.note, e.created_at::text as at, u.name as by
  from cash_entries e join users u on u.id = e.created_by left join staff s on s.id = e.staff_id`;
type Cross = { id: string; amount: number; day: string; cancelled: string | null; note: string; who: string; supplier: string; bill: string | null };
const CROSS = `select a.id, a.amount, a.day, a.cancelled_on as cancelled, a.note, coalesce(c.name, nullif(b.customer_name, ''), 'Walk-in') as who, s.name as supplier, b.number as bill
  from adjustments a join suppliers s on s.id = a.supplier_id left join customers c on c.id = a.customer_id left join bills b on b.id = a.bill_id where a.kind = 'direct'`;

export const entryName = (e: Pick<Entry, "kind" | "what" | "staff" | "direction">) => ({
  expense: e.what, salary: `Salary, ${e.staff}`, advance: `Advance, ${e.staff}`, family: `Family, ${e.what}`,
  home: e.direction === "out" ? "Taken home" : "Brought back from home", bank: e.direction === "out" ? "Cash put in the bank" : "Cash taken from the bank",
})[e.kind];
const words = (...w: (string | false | null | undefined)[]) => w.filter(Boolean).join(", ");

/** A day that is closed keeps its ticks as they were then. */
export async function summary(ctx: Ctx, d: string, begin?: Awaited<ReturnType<typeof dayStart>>): Promise<Summary> {
  const { tx } = ctx, { closing, start, known, since } = begin ?? (await dayStart(ctx, d));
  const first = (await tx.one<{ day: string | null }>("select min(day) as day from day_closings where entries is not null and day < $1", [d])).day;
  // Not seen in the bank by the end of an earlier day. Nothing from before the first day that was checked this way
  const open = (day: string, off: string, tab: string, letter: string, id: string) =>
    `${day} >= $2 and ${day} < $1 and (${off} is null or ${off} > $1) and not exists (select 1 from day_checks k where k.tab = ${tab} and k.subject = '${letter}:' || ${id} and k.checked and k.day < $1)`;
  const pays = await tx.many<Pay>(`${PAY} where p.paid_on = $1 or p.cancelled_on = $1 order by p.created_at, p.line_no`, [d]);
  const entries = await tx.many<Entry>(`${ENTRY} where e.day = $1 or e.cancelled_on = $1 order by e.created_at`, [d]);
  const cross = await tx.many<Cross>(`${CROSS} and a.day = $1 order by a.created_at`, [d]);
  const latePays = await tx.many<Pay>(
    `${PAY} where ${open("p.paid_on", "p.cancelled_on", "case p.method when 'upi' then 'upi' else 'bank' end", "p", "p.id")} and p.method <> 'cash' and (p.paid_on >= $3 or (p.method = 'cheque' and p.direction = 'in')) order by p.paid_on, p.created_at`,
    [d, addDays(first ?? d, -CHEQUE_DAYS), first ?? d]);
  const lateEntries = first ? await tx.many<Entry>(`${ENTRY} where ${open("e.day", "e.cancelled_on", "case e.method when 'upi' then 'upi' else 'bank' end", "e", "e.id")} and (e.method <> 'cash' or e.kind = 'bank') order by e.created_at`, [d, first]) : [];
  const lateCross = first ? await tx.many<Cross>(`${CROSS} and ${open("a.day", "a.cancelled_on", "'upi'", "a", "a.id")} order by a.created_at`, [d, first]) : [];

  const empty = (): TabList => ({ lines: [], in: 0, out: 0, cross: [], earlier: [] });
  const tabs: Record<Tab, TabList> = { cash: empty(), upi: empty(), bank: empty() };
  const put = (tab: Tab, l: Omit<Line, "checked">) => {
    tabs[tab].lines.push({ ...l, checked: false });
    if (!l.off) tabs[tab][l.amount < 0 ? "out" : "in"] += Math.abs(l.amount);
  };

  put("cash", { id: "open", name: "Opening balance", sub: !known ? "Not known yet. Write it when you close the day" : since ? `Left in the drawer on ${showDay(since, d)}` : "In the drawer at the start", pic: "lock", amount: start, subject: openingSubject(d, start) });

  const date = (x: string) => (x !== d ? showDay(x, d) : d === ctx.today ? "today" : "that day");
  const payLine = (p: Pay): Omit<Line, "checked" | "amount"> & { amount: number } => {
    const cheque = p.method === "cheque", at = p.banked && p.banked <= d ? "bank" as const : "hand" as const, mine = cheque && p.direction === "in";
    const about = p.ret ? `Return ${p.ret}` : p.bill ? `Bill ${p.bill}` : p.customer && p.direction === "in" ? "Old dues" : "";
    const sub = mine ? `Cheque${p.note ? ` ${p.note}` : ""}. ${at === "bank" ? `Put in the bank ${date(p.banked!)}` : `Taken ${date(p.day)}`}`
      : words(about, p.method === "bank" && "Bank transfer", cheque && "Cheque", p.note, p.cancelled && p.cancelled > d && p.day === d && `cancelled ${showDay(p.cancelled, d)}`) || "Paid";
    return {
      id: p.id, name: p.who, sub, pic: p.ret ? "ret" : p.supplier ? "truck" : p.customer ? "customers" : "bill", amount: p.direction === "in" ? p.amount : -p.amount,
      // A cheque with us is looked at every day until it goes to the bank
      subject: mine && at === "hand" ? `hand:${p.id}:${d}` : `p:${p.id}`, ...(mine && { cheque: { id: p.id, number: p.note, who: p.who, at } }),
    };
  };
  const tabOf = (m: Method): Tab => (m === "cheque" ? "bank" : m);
  const retail = pays.filter((p) => p.method === "cash" && p.atSale && p.saleType === "retail" && p.day === d && p.cancelled !== d);
  if (retail.length) {
    const sum = retail.reduce((a, p) => a + p.amount, 0);
    // Another bill changes the line, so its tick goes
    put("cash", { id: "retail", name: `Retail, ${count(retail.length, "bill")}`, sub: "", pic: "bill", amount: sum, subject: `retail:${d}:${retail.length}:${sum}`, bills: retail.map((p) => ({ id: p.billId!, number: p.bill!, name: p.who, amount: p.amount })) });
  }
  for (const p of pays) {
    if (retail.includes(p)) continue;
    const l = payLine(p), { cheque, ...plain } = l, bounced = p.method === "cheque";
    if (p.day !== d) put(tabOf(p.method), { ...plain, sub: `${bounced ? `Cheque${p.note ? ` ${p.note}` : ""} bounced or was cancelled` : "Cancelled"}. It was from ${showDay(p.day, d)}`, amount: -l.amount, subject: bounced ? null : `x:${p.id}` });
    else if (p.cancelled === d) put(tabOf(p.method), { ...plain, sub: bounced && p.direction === "in" ? "Cheque bounced or was cancelled. They owe it again" : words(p.bill && `Bill ${p.bill}`, "cancelled"), subject: null, off: true });
    else put(tabOf(p.method), { ...plain, ...(cheque && { cheque }) });
  }

  const entryLines = (e: Entry): [Tab, Omit<Line, "checked">][] => {
    const amount = e.direction === "in" ? e.amount : -e.amount, by = `By ${e.by}, ${showClock(e.at)}`;
    const note = [e.cut > 0 && `${inr(e.amount + e.cut)} less ${inr(e.cut)} advance`, e.note, by].filter(Boolean).join(". ");
    const pic = ({ expense: /freight|tempo/i.test(e.what) ? "truck" : "file", salary: "user", advance: "user", family: "user", home: "shop", bank: "payments" } as const)[e.kind];
    const line = { id: e.id, name: entryName(e), sub: note, pic, amount, subject: `e:${e.id}`, entry: e.id };
    return e.kind === "bank" ? [["cash", line], ["bank", { ...line, amount: -amount }]] : [[e.method, line]];
  };
  for (const e of entries) for (const [tab, { entry, ...l }] of entryLines(e)) {
    if (e.day !== d) put(tab, { ...l, sub: `Cancelled. It was from ${showDay(e.day, d)}`, amount: -l.amount, subject: `x:${e.id}` });
    else if (e.cancelled === d) put(tab, { ...l, sub: "Cancelled", subject: null, off: true });
    else if (e.cancelled) put(tab, { ...l, sub: `${l.sub}. Cancelled ${showDay(e.cancelled, d)}` });
    else put(tab, { ...l, entry });
  }

  const crossLine = (a: Cross): Line => ({ id: a.id, name: `${a.who} paid ${a.supplier}`, sub: words(a.day !== d && showDay(a.day, d), a.bill && `Bill ${a.bill}`, a.note, a.cancelled && "cancelled") || "No note", pic: "ret", amount: a.amount, subject: a.cancelled ? null : `a:${a.id}`, checked: false, off: !!a.cancelled });
  tabs.upi.cross = [...lateCross, ...cross].map(crossLine);
  for (const p of latePays) { const l = payLine(p); tabs[tabOf(p.method)].earlier.push({ ...l, sub: l.cheque ? l.sub : words(showDay(p.day, d), l.sub), checked: false }); }
  // Cash put in the bank yesterday is looked for in the bank only
  for (const e of lateEntries) for (const [tab, l] of entryLines(e)) if (tab !== "cash") tabs[tab].earlier.push({ ...l, entry: undefined, sub: words(showDay(e.day, d), l.sub), checked: false });

  const all = TABS.flatMap((tab) => [...tabs[tab].lines, ...tabs[tab].cross, ...tabs[tab].earlier].map((l) => ({ tab, l })));
  const ticks = new Map((await tx.many<{ tab: string; subject: string; day: string }>("select tab, subject, day from day_checks where checked and subject = any($1)", [all.flatMap(({ l }) => l.subject ?? [])])).map((k) => [`${k.tab} ${k.subject}`, k.day]));
  for (const { tab, l } of all) {
    const on = l.subject && ticks.get(`${tab} ${l.subject}`);
    l.checked = !!on && (!closing || on <= d);
  }
  return { start, startKnown: known, drawer: tabs.cash.in - tabs.cash.out, tabs };
}

/** What has a tick box on one tab. */
/** A changed opening balance has to be ticked again. */
export const openingSubject = (day: string, start: number) => `open:${day}:${start}`;
export const toCheck = (t: TabList) => [...t.lines, ...t.cross, ...t.earlier].filter((l) => l.subject);

export type StaffRow = { id: string; name: string; active: boolean; signsIn: boolean; /** Given and not yet cut from a salary */ advance: number; /** The last whole salary */ salary: number | null };
export const staff = (ctx: Ctx) => ctx.tx.many<StaffRow>(
  `select s.id, s.name, s.active, s.user_id is not null as "signsIn", ${ADVANCE} as advance,
     (select amount + cut from cash_entries where staff_id = s.id and kind = 'salary' and status = 'ok' order by day desc, created_at desc limit 1) as salary
     from staff s order by s.active desc, s.name`);

export type EntryFacts = { staff: StaffRow[]; family: string[]; home: number };
/** What the Add entry box needs. */
export const entryFacts = async (ctx: Ctx): Promise<EntryFacts> => ({
  staff: (await staff(ctx)).filter((s) => s.active), home: await cashAtHome(ctx),
  family: (await ctx.tx.many<{ name: string }>(
    `select name from (select what as name, max(created_at) as at from cash_entries where kind = 'family' and status = 'ok' group by 1
       union all select name, null from users where role = 'owner' and active) x group by name order by max(at) desc nulls last, name limit 12`)).map((r) => r.name),
});

export type OwnExpense = { id: string; what: string; amount: number; method: Method; note: string; at: string; off: boolean };
/** What one person wrote today with Add expense. */
export const myExpenses = (ctx: Ctx) => ctx.tx.many<OwnExpense>(
  `select id, what, amount, method, note, created_at::text as at, status <> 'ok' as off from cash_entries where kind = 'expense' and created_by = $1 and day = $2 order by created_at desc`, [ctx.user.id, ctx.today]);
