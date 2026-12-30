"use client";
import Link from "next/link";
import { useState } from "react";
import { showDay } from "@/lib/dates";
import { phoneText } from "@/lib/labels";
import { inr, rupees } from "@/lib/money";
import { findPeople } from "@/lib/search";
import type { Customer, DueRow } from "@/server/queries";
import { Empty, SearchBox } from "@/ui/bits";
import { Avatar, Icon } from "@/ui/icons";
import { owesText } from "@/ui/people";

const AGES = [["b30", "Up to 30 days"], ["b60", "31 to 60"], ["b90", "61 to 90"], ["older", "Over 90"]] as const;

/** With an empty search box this is the dues list, oldest first. */
export function CustomerList({ all, owing, today }: { all: Customer[]; owing: DueRow[]; today: string }) {
  const [text, setText] = useState(""), [age, setAge] = useState<"" | (typeof AGES)[number][0]>(""), [everyone, setEveryone] = useState(false);
  const sum = (f: (d: DueRow) => number) => owing.reduce((a, d) => a + f(d), 0);
  const rows = owing.filter((d) => !age || d.aged[age] > 0);
  const found = text.trim() ? findPeople(text, all, 50) : everyone ? [...all].sort((a, b) => a.name.localeCompare(b.name)) : null;
  return (
    <>
      <SearchBox label="Name or phone number" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Which customers">
        <button type="button" className="chip" aria-pressed={!found} onClick={() => (setText(""), setEveryone(false))}>Who owes</button>
        <button type="button" className="chip" aria-pressed={!!found} onClick={() => setEveryone(true)}>Everyone ({all.length})</button>
      </div>
      {found ? (
        found.length ? (
          <div className="list">
            {found.map((c) => {
              const owes = <span className={c.balance === 0 ? "font-medium text-muted" : "font-bold"}>{owesText(c.balance)}</span>;
              return (
                <Link key={c.id} href={`/customers/${c.id}`} className="row">
                  <Avatar name={c.name} />
                  <span className="min-w-0 flex-1"><span className="name truncate">{c.name}</span><span className="hint block">{[phoneText(c.phone), c.address].filter(Boolean).join(", ")}</span><span className="mt-0.5 block text-[15px] md:hidden">{owes}</span></span>
                  <span className="shrink-0 text-right max-md:hidden">{owes}</span><Icon name="next" size={18} weight={2.2} className="text-muted md:hidden" />
                </Link>
              );
            })}
          </div>
        ) : <Empty icon={text.trim() ? "search" : "customers"}>{text.trim() ? "No customer matches" : "No customers yet"}</Empty>
      ) : (
        <>
          <div className="panel">
            <p className="text-[15px] font-medium text-muted">Customers owe</p><p className="huge">{inr(sum((d) => d.balance))}</p>
            <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4" role="group" aria-label="How old the dues are">
              {AGES.map(([k, name]) => (
                <button key={k} type="button" className="opt gap-0" aria-pressed={age === k} onClick={() => setAge(age === k ? "" : k)}>
                  <small>{name}</small><span className="text-lg font-bold tabular-nums">{inr(sum((d) => d.aged[k]))}</span>
                </button>
              ))}
            </div>
          </div>
          {rows.length ? (
            <>
              <div className="list lg:hidden">
                {rows.map((d) => (
                  <Link key={d.id} href={`/customers/${d.id}`} className="row">
                    <Avatar name={d.name} />
                    <span className="min-w-0 flex-1"><span className="name truncate">{d.name}</span>
                      <span className="hint block">{d.lastPaid ? `Last paid ${showDay(d.lastPaid, today)}` : "Never paid yet"}</span></span>
                    <span className="text-right"><span className="num amount block">{inr(d.balance)}</span><span className={`tag mt-1 ${d.aged.oldestDays > 60 ? "tag-warn" : ""}`}>{d.aged.oldestDays} days</span></span>
                  </Link>
                ))}
              </div>
              <table className="table max-lg:hidden">
                <thead><tr><th>Customer</th><th>Last paid</th>{AGES.map(([k, n]) => <th key={k} className="num">{n}</th>)}<th className="num">Owes</th></tr></thead>
                <tbody>
                  {rows.map((d) => (
                    <tr key={d.id}>
                      <td><span className="flex items-center gap-3"><Avatar name={d.name} /><span className="min-w-0"><Link className="block font-semibold hover:underline" href={`/customers/${d.id}`}>{d.name}</Link><span className="hint block">{phoneText(d.phone)}</span></span></span></td>
                      <td>{d.lastPaid ? showDay(d.lastPaid, today) : "Never"}</td>
                      {AGES.map(([k]) => <td key={k} className={`num ${k === "older" && d.aged[k] ? "font-semibold text-orange" : ""}`}>{d.aged[k] ? rupees(d.aged[k]) : ""}</td>)}
                      <td className="num font-bold">{inr(d.balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : <Empty icon="check">{age ? "Nobody has dues this old" : "Nobody owes anything"}</Empty>}
        </>
      )}
    </>
  );
}
