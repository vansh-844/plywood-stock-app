"use client";
import Link from "next/link";
import { useState } from "react";
import { showDay } from "@/lib/dates";
import { dueText } from "@/lib/dues";
import { count, phoneText } from "@/lib/labels";
import { inr, rupees } from "@/lib/money";
import { findPeople } from "@/lib/search";
import type { Customer, DueRow, Supplier } from "@/server/queries";
import { Empty, SearchBox } from "@/ui/bits";
import { Avatar, Icon, Pic } from "@/ui/icons";
import { Below, STEP, useKept } from "@/ui/lazy";
import { owesText } from "@/ui/people";
import type { Show } from "./shows";

const AGES = [["b30", "Up to 30 days"], ["b60", "31 to 60"], ["b90", "61 to 90"], ["older", "Over 90"]] as const;

/** Who has to pay now, who owes at all, everyone, and suppliers. Typing a name looks through all of them. */
export function CustomerList({ start, all, owing, suppliers, today, owner }: { start: Show; all: Customer[]; owing: DueRow[]; suppliers: Supplier[]; today: string; owner: boolean }) {
  const [text, setText] = useState(""), [age, setAge] = useState<"" | (typeof AGES)[number][0]>(""), [show, setShow] = useState<Show>(start), [n, setN] = useState(STEP);
  useKept("parties", { text, age, show, n }, (was) => (setText(was.text), setAge(was.age), setShow(was.show), setN(was.n)));
  const below = (all: number) => all > n && <Below key={n} onSeen={() => setN(n + STEP)} />;
  const sum = (f: (d: DueRow) => number) => owing.reduce((a, d) => a + f(d), 0);
  const rows = owing.filter((d) => !age || d.aged[age] > 0);
  const typed = !!text.trim(), found = typed ? findPeople(text, all, 50) : show === "everyone" ? [...all].sort((a, b) => a.name.localeCompare(b.name)) : null;
  const sellers = typed ? findPeople(text, suppliers, 50) : show === "suppliers" ? suppliers : [];
  const late = owing.filter((d) => d.due.amount > 0).sort((a, b) => b.due.late - a.due.late || b.due.amount - a.due.amount);
  const choose = (s: Show) => (setText(""), setShow(s), setN(STEP)), chip = (s: Show, name: string) => <button type="button" className="chip" aria-pressed={!typed && show === s} onClick={() => choose(s)}>{name}</button>;
  const supplierRows = sellers.length > 0 && (<>
    <div className="list">
      {sellers.slice(0, n).map((s) => (
        <Link key={s.id} href={`/suppliers/${s.id}`} prefetch={false} className="row">
          <Pic name="truck" /><span className="min-w-0 flex-1"><span className="name truncate">{s.name}</span><span className="hint block">{["Supplier", phoneText(s.phone)].filter(Boolean).join(", ")}</span></span>
          {s.balance !== null && <span className={`max-w-[150px] shrink-0 text-right text-[15px] ${s.balance ? "font-bold" : "font-medium text-muted"}`}>{s.balance ? owesText(-s.balance) : "Nothing to pay"}</span>}
        </Link>
      ))}
    </div>
    {below(sellers.length)}
  </>);
  return (
    <>
      <SearchBox label="Name or phone number" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Which parties">
        {chip("due", `Due now (${late.length})`)}{chip("owes", "Who owes")}{chip("everyone", `Everyone (${all.length})`)}{chip("suppliers", `Suppliers (${suppliers.length})`)}
      </div>
      {typed && supplierRows}
      {show === "suppliers" && !typed ? (
        <>
          {owner && suppliers.length > 0 && <div className="panel"><p className="text-[15px] font-medium text-muted">The shop owes suppliers</p><p className="huge">{inr(suppliers.reduce((a, s) => a + Math.max(0, s.balance ?? 0), 0))}</p></div>}
          {supplierRows || <Empty icon="truck">No suppliers yet</Empty>}
        </>
      ) : show === "due" && !typed ? (
        <>
          <div className="panel"><p className="text-[15px] font-medium text-muted">Due today or earlier</p><p className="huge" data-testid="due">{inr(sum((d) => d.due.amount))}</p></div>
          {late.length ? (<>
            <div className="list">
              {late.slice(0, n).map((d) => (
                <Link key={d.id} href={`/customers/${d.id}`} prefetch={false} className="row">
                  <Avatar name={d.name} />
                  <span className="min-w-0 flex-1"><span className="name truncate">{d.name}</span><span className="hint block">{[phoneText(d.phone), `${count(d.paymentDays, "day")} to pay`, d.balance > d.due.amount && `owes ${inr(d.balance)} in all`].filter(Boolean).join(", ")}</span></span>
                  <span className="text-right"><span className="num amount block">{inr(d.due.amount)}</span><span className={`tag mt-1 ${d.due.late ? "tag-warn" : ""}`}>{d.due.late ? dueText(d.due) : "Due today"}</span></span>
                </Link>
              ))}
            </div>
            {below(late.length)}
          </>) : <Empty icon="check">Nobody has to pay today</Empty>}
        </>
      ) : found ? (
        found.length ? (<>
          <div className="list">
            {found.slice(0, n).map((c) => {
              const owes = <span className={c.balance === 0 ? "font-medium text-muted" : "font-bold"}>{owesText(c.balance)}</span>;
              return (
                <Link key={c.id} href={`/customers/${c.id}`} prefetch={false} className="row">
                  <Avatar name={c.name} />
                  <span className="min-w-0 flex-1"><span className="name truncate">{c.name}</span><span className="hint block">{[phoneText(c.phone), c.address].filter(Boolean).join(", ")}</span><span className="mt-0.5 block text-[15px] md:hidden">{owes}</span></span>
                  <span className="shrink-0 text-right max-md:hidden">{owes}</span><Icon name="next" size={18} weight={2.2} className="text-muted md:hidden" />
                </Link>
              );
            })}
          </div>
          {below(found.length)}
        </>) : !sellers.length && <Empty icon={typed ? "search" : "customers"}>{typed ? "Nobody matches" : "No parties yet"}</Empty>
      ) : (
        <>
          <div className="panel">
            <p className="text-[15px] font-medium text-muted">Parties owe</p><p className="huge">{inr(sum((d) => d.balance))}</p>
            <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4" role="group" aria-label="How old the dues are">
              {AGES.map(([k, name]) => (
                <button key={k} type="button" className="opt gap-0" aria-pressed={age === k} onClick={() => (setAge(age === k ? "" : k), setN(STEP))}>
                  <small>{name}</small><span className="text-lg font-bold tabular-nums">{inr(sum((d) => d.aged[k]))}</span>
                </button>
              ))}
            </div>
          </div>
          {rows.length ? (
            <>
              <div className="list lg:hidden">
                {rows.slice(0, n).map((d) => (
                  <Link key={d.id} href={`/customers/${d.id}`} prefetch={false} className="row">
                    <Avatar name={d.name} />
                    <span className="min-w-0 flex-1"><span className="name truncate">{d.name}</span>
                      <span className="hint block">{d.lastPaid ? `Last paid ${showDay(d.lastPaid, today)}` : "Never paid yet"}</span></span>
                    <span className="text-right"><span className="num amount block">{inr(d.balance)}</span><span className={`tag mt-1 ${d.aged.oldestDays > 60 ? "tag-warn" : ""}`}>{d.aged.oldestDays} days</span></span>
                  </Link>
                ))}
              </div>
              <table className="table max-lg:hidden">
                <thead><tr><th>Party</th><th>Last paid</th>{AGES.map(([k, n]) => <th key={k} className="num">{n}</th>)}<th className="num">Owes</th></tr></thead>
                <tbody>
                  {rows.slice(0, n).map((d) => (
                    <tr key={d.id}>
                      <td><span className="flex items-center gap-3"><Avatar name={d.name} /><span className="min-w-0"><Link className="block font-semibold hover:underline" prefetch={false} href={`/customers/${d.id}`}>{d.name}</Link><span className="hint block">{phoneText(d.phone)}</span></span></span></td>
                      <td>{d.lastPaid ? showDay(d.lastPaid, today) : "Never"}</td>
                      {AGES.map(([k]) => <td key={k} className={`num ${k === "older" && d.aged[k] ? "font-semibold text-orange" : ""}`}>{d.aged[k] ? rupees(d.aged[k]) : ""}</td>)}
                      <td className="num font-bold">{inr(d.balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {below(rows.length)}
            </>
          ) : <Empty icon="check">{age ? "Nobody has dues this old" : "Nobody owes anything"}</Empty>}
        </>
      )}
    </>
  );
}
