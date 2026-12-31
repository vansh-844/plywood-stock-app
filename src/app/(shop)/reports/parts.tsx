"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { showDay } from "@/lib/dates";
import { count, METHOD_NAME, sizeText } from "@/lib/labels";
import { num } from "@/lib/money";
import { change, changeText, nameOf, roughly, shortName, unitName, whole, type Step } from "@/lib/report";
import type { ItemRow, Money, OweGroup, PartyRow, StockReport } from "@/server/reports";
import { Bars } from "@/ui/bars";
import { Empty, H2, More, Note, Problem, Words } from "@/ui/bits";
import { Avatar, goodsIcon, Pic } from "@/ui/icons";
import { Bones, RowBones } from "@/ui/skeleton";
import { get } from "./get";

/** One report. It is asked for when it is nearly in sight, so opening the page stays light. While another choice is on its way the old one stays, paler. */
function Part<T>({ path, bones, children }: { path: string; bones: ReactNode; children: (data: T) => ReactNode }) {
  const [got, setGot] = useState<{ path: string; data: T } | null>(null), [failed, setFailed] = useState<string | null>(null), [near, setNear] = useState(false);
  const at = useRef<HTMLDivElement>(null), running = useRef<AbortController | null>(null);
  useEffect(() => {
    const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) (o.disconnect(), setNear(true)); }, { rootMargin: "300px 0px" });
    o.observe(at.current!);
    return () => o.disconnect();
  }, []);
  const load = useCallback(async () => {
    running.current?.abort();
    const mine = running.current = new AbortController();
    try {
      const data = await get<T>(path, mine.signal);
      if (!mine.signal.aborted) (setGot({ path, data }), setFailed(null));
    } catch { if (!mine.signal.aborted) setFailed(path); }
  }, [path]);
  useEffect(() => {
    if (near) load();
    return () => running.current?.abort();
  }, [near, load]);
  const waiting = got?.path !== path;
  return (
    <div ref={at} aria-busy={near && waiting && failed !== path}>
      {failed === path ? <Problem>This report could not be loaded. Check the internet. <button type="button" className="underline" onClick={() => (setFailed(null), load())}>Try again</button></Problem>
        : got ? <div className={waiting ? "pointer-events-none opacity-45 transition-opacity delay-100" : ""}>{children(got.data)}</div> : <Bones now>{bones}</Bones>}
    </div>
  );
}
const Choice = <K extends string>({ label, items, on, set }: { label: string; items: [K, string][]; on: K; set: (k: K) => void }) => (
  <div className="-mx-[var(--side)] flex gap-2 overflow-x-auto px-[var(--side)] py-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0" role="group" aria-label={label}>{items.map(([k, t]) => <button key={k} type="button" className="chip shrink-0" aria-pressed={on === k} onClick={() => set(k)}>{t}</button>)}</div>
);
/** The first rows of a list, and the rest behind a button. */
function Rows({ children }: { children: ReactNode[] }) {
  const [all, setAll] = useState(false);
  return <><div className="list">{all ? children : children.slice(0, 5)}</div>{children.length > 5 && <button type="button" className="link" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show ${children.length}`}</button>}</>;
}
const Changed = ({ now, was }: { now: number; was: number | null }) => {
  if (was === null) return null;
  const pc = change(now, was);
  return <span className={`tag mt-1 ${pc !== null && pc < 0 ? "tag-warn" : ""}`}>{pc === null ? "New" : changeText(pc)}</span>;
};
const End = ({ children, more }: { children: ReactNode; more?: ReactNode }) => <span className="text-right"><span className="num amount block">{children}</span>{more}</span>;
const qtyText = (i: ItemRow) => [count(i.qty, i.word), i.unit === "sqft" && `${num(i.area)} sq ft`].filter(Boolean).join(", ");
const percent = (part: number, of: number) => `${Math.round((part / of) * 1000) / 10}%`;

export function TopItems({ query, units }: { query: string; units: string[] }) {
  const [asked, setSort] = useState("amount"), sort = asked === "amount" || units.includes(asked) ? asked : "amount";
  return (
    <section aria-label="Top items"><H2>Top items</H2>
      {units.length > 0 && <Choice label="Order by" items={[["amount", "By amount"], ...units.slice(0, 6).map((u) => [u, `By ${unitName(u)}`] as [string, string])]} on={sort} set={setSort} />}
      <Part<{ rows: ItemRow[] }> path={`/api/reports/items?${query}&sort=${encodeURIComponent(sort)}`} bones={<RowBones n={5} />}>
        {({ rows }) => rows.length ? <Rows>{rows.map((i) => {
          const now = sort === "amount" ? i.amount : sort === "sqft" ? i.area : i.qty;
          return <Link key={i.id} href={`/stock/${i.id}`} prefetch={false} className="row"><Pic name={goodsIcon(i.word)} /><Words name={i.name} sub={sort === "amount" ? qtyText(i) : whole(i.amount)} /><End more={<Changed now={now} was={i.was} />}>{sort === "amount" ? whole(i.amount) : `${num(now)} ${unitName(sort)}`}</End></Link>;
        })}</Rows> : <Empty icon="stock">Nothing was sold in these dates</Empty>}
      </Part>
    </section>
  );
}

export function TopParties({ query }: { query: string }) {
  const [less, setLess] = useState<"" | "1">("");
  return (
    <section aria-label="Top parties"><H2>Top parties</H2>
      <Choice label="Which parties" items={[["", "Bought the most"], ["1", "Buying less"]]} on={less} set={setLess} />
      <Part<{ rows: PartyRow[]; compared: boolean }> path={`/api/reports/parties?${query}&less=${less}`} bones={<RowBones n={5} />}>
        {({ rows, compared }) => rows.length ? <Rows>{rows.map((p) => {
          const inside = <><Avatar name={p.name} /><Words name={p.name} sub={less ? `${whole(p.was!)} before` : count(p.bills, "bill")} /><End more={<Changed now={p.amount} was={p.was} />}>{whole(p.amount)}</End></>;
          return p.id ? <Link key={p.id} href={`/customers/${p.id}`} prefetch={false} className="row">{inside}</Link> : <div key="walk-in" className="row">{inside}</div>;
        })}</Rows> : <Empty icon="customers">{less && !compared ? "There are no earlier bills to compare with yet" : less ? "Nobody is buying less" : "Nothing was sold in these dates"}</Empty>}
      </Part>
    </section>
  );
}

/** `known` is the part of the sales with a purchase rate. The months are here already, from the first report. */
export function Profit({ query, by, bars, profit, known, amount }: { query: string; by: Step; bars: { key: string; profit: number }[]; profit: number; known: number; amount: number }) {
  return (
    <section aria-label="Profit on goods"><H2>Profit on goods</H2>
      {known <= 0 ? <Note kind="plain">No purchase rates are known for what was sold in these dates. Profit shows for bills made after the owner types the rate on a purchase.</Note> : (
        <div className="space-y-3">
          <p className="hint">Sale price less the purchase rate, before GST and before rent, wages and other costs. {known < amount ? `Worked out on ${whole(known)} of ${whole(amount)} sold, where the rate is known.` : ""}</p>
          <div><span className="huge" data-testid="profit">{whole(profit)}</span><p className="hint mt-0.5">{percent(profit, known)} of the sale price</p></div>
          <Bars label={`Profit for each ${by}`} series={[{ name: "Profit", color: "green" }]} bars={bars.map((b) => ({ key: b.key, name: nameOf(b.key, by), short: shortName(b.key, by), values: [b.profit] }))} side={roughly} tell={(i) => <><strong>{nameOf(bars[i].key, by)}</strong>: {whole(bars[i].profit)}</>} />
          <Part<{ rows: ItemRow[] }> path={`/api/reports/items?${query}&sort=profit`} bones={<RowBones n={5} />}>
            {({ rows }) => rows.length ? <Rows>{rows.map((i) => <Link key={i.id} href={`/stock/${i.id}`} prefetch={false} className="row"><Pic name={goodsIcon(i.word)} /><Words name={i.name} sub={`${percent(i.profit!, i.known)} of ${whole(i.known)} sold`} /><End>{whole(i.profit!)}</End></Link>)}</Rows> : <Empty icon="stock">No item made a profit in these dates</Empty>}
          </Part>
        </div>
      )}
    </section>
  );
}

const AGE = { b30: "Up to 30 days", b60: "31 to 60 days", b90: "61 to 90 days", older: "Over 90 days" };
export function Owes() {
  return (
    <section aria-label="Who owes, and for how long"><H2 right={<Link className="link" href="/customers">All parties</Link>}>Who owes, and for how long</H2>
      <Part<{ total: number; groups: OweGroup[] }> path="/api/reports/owes" bones={<RowBones n={4} pic={false} />}>
        {({ total, groups }) => total ? (
          <div className="space-y-2">
            <p className="hint">As of today, counted from the date of each bill</p>
            {groups.map((g) => (
              <details key={g.key} className="more"><summary><span className="min-w-0 flex-1 py-2"><span className="flex justify-between gap-3"><span>{AGE[g.key]}</span><span className="num">{whole(g.amount)}</span></span>
                <span aria-hidden className="mt-1.5 block h-2 rounded-full bg-soft2"><span className={`block h-2 rounded-full ${g.key === "older" ? "bg-orange" : "bg-bar"}`} style={{ width: `${(g.amount / total) * 100}%` }} /></span></span></summary>
                <div>{g.rows.length ? <><div className="list">{g.rows.map((r) => <Link key={r.id} href={`/customers/${r.id}`} prefetch={false} className="row"><Words name={r.name} /><span className="num amount">{whole(r.amount)}</span></Link>)}</div>{g.parties > g.rows.length && <p className="hint pt-2">The {g.rows.length} largest of {count(g.parties, "party")}</p>}</> : <p className="hint">Nobody</p>}</div>
              </details>
            ))}
          </div>
        ) : <Empty icon="check">Nobody owes anything</Empty>}
      </Part>
    </section>
  );
}

export function MoneyInOut({ query, by }: { query: string; by: Step }) {
  return (
    <section aria-label="Money in and out"><H2 right={<Link className="link" href="/payments">Payments</Link>}>Money in and out</H2>
      <Part<Money> path={`/api/reports/money?${query}`} bones={<RowBones n={4} pic={false} />}>
        {(m) => m.in || m.out ? (
          <div className="space-y-3">
            <p className="text-[17px]">Received <strong>{whole(m.in)}</strong>, paid <strong>{whole(m.out)}</strong>. New credit given: <strong>{whole(m.credit)}</strong>.</p>
            <Bars label={`Money received and paid for each ${by}. The totals are in the list below.`} series={[{ name: "Received", color: "green" }, { name: "Paid", color: "orange" }]} side={roughly}
              bars={m.bars.map((b) => ({ key: b.key, name: nameOf(b.key, by), short: shortName(b.key, by), values: [b.in, b.out] }))}
              tell={(i) => <><strong>{nameOf(m.bars[i].key, by)}</strong>: {whole(m.bars[i].in)} received, {whole(m.bars[i].out)} paid</>} />
            <table className="table"><thead><tr><th scope="col">Way</th><th scope="col" className="num">Received</th><th scope="col" className="num">Paid</th></tr></thead>
              <tbody>{m.methods.filter((x) => x.in || x.out).map((x) => <tr key={x.method}><td>{METHOD_NAME[x.method]}</td><td className="num font-semibold">{whole(x.in)}</td><td className="num font-semibold">{whole(x.out)}</td></tr>)}</tbody></table>
            <More title="The same as a list"><div className="max-h-[60dvh] overflow-y-auto" tabIndex={0} role="group" aria-label="Money for each part"><table className="table"><thead><tr><th scope="col" className="capitalize">{by}</th><th scope="col" className="num">Received</th><th scope="col" className="num">Paid</th></tr></thead><tbody>{m.bars.map((b) => <tr key={b.key}><td>{nameOf(b.key, by)}</td><td className="num">{whole(b.in)}</td><td className="num">{whole(b.out)}</td></tr>).reverse()}</tbody></table></div></More>
          </div>
        ) : <Empty icon="payments">No money came in or went out in these dates</Empty>}
      </Part>
    </section>
  );
}

const early = (needs: number, billing: number) => `This shows after ${needs} days of bills without a long break. So far: ${count(billing, "day")}.`;
type Goods = { name: string; length: number | null; width: number | null; dimUnit: string | null };
const goodsName = (g: Goods) => [g.name, sizeText(g, g.dimUnit)].filter(Boolean).join(", ");
export function StockToActOn({ today }: { today: string }) {
  return (
    <section aria-label="Stock to act on"><H2 right={<Link className="link" href="/stock">All stock</Link>}>Stock to act on</H2>
      <Part<StockReport> path="/api/reports/stock" bones={<div className="grid gap-x-10 lg:grid-cols-2"><RowBones n={4} /><RowBones n={4} /></div>}>
        {({ billing, out, unsold }) => (
          <div className="grid items-start gap-x-10 gap-y-5 *:min-w-0 lg:grid-cols-2">
            <div className="space-y-1"><h3 className="text-[17px] font-bold">Will run out within 14 days</h3>
              {out === null ? <Note kind="plain">{early(30, billing)}</Note> : out.length ? <Rows>{out.map((g) => <Link key={g.id} href={`/stock/${g.productId}`} prefetch={false} className="row"><Pic name={goodsIcon(g.word)} /><Words name={goodsName(g)} sub={g.qty > 0 ? `${count(g.qty, g.word)} left` : "None left"} /><span className="tag tag-warn">{g.qty <= 0 ? "Finished" : g.days < 1 ? "Within a day" : `About ${count(g.days, "day")}`}</span></Link>)}</Rows> : <p className="hint">Nothing, at the speed items sell now</p>}
            </div>
            <div className="space-y-1"><h3 className="text-[17px] font-bold">Not sold for 90 days</h3>
              {unsold === null ? <Note kind="plain">{early(90, billing)}</Note> : unsold.length ? <Rows>{unsold.map((g) => <Link key={g.id} href={`/stock/${g.productId}`} prefetch={false} className="row"><Pic name={goodsIcon(g.word)} /><Words name={goodsName(g)} sub={`${count(g.qty, g.word)} in stock, ${g.last ? `last sold ${showDay(g.last, today)}` : "never sold"}`} />{g.worth !== null && <End more={<span className="hint">at cost</span>}>{whole(g.worth)}</End>}</Link>)}</Rows> : <p className="hint">Everything in stock has sold</p>}
            </div>
          </div>
        )}
      </Part>
    </section>
  );
}
