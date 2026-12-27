"use client";
import Link from "next/link";
import { useState } from "react";
import { showDay } from "@/lib/dates";
import { phoneText } from "@/lib/labels";
import { inr, rupees } from "@/lib/money";
import { findPeople } from "@/lib/search";
import type { Customer, DueRow } from "@/server/queries";
import { Empty } from "@/ui/bits";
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
      <label><span className="sr-only">Find a customer</span><input className="field min-h-14 text-[18px]" type="search" placeholder="Name or phone number" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" /></label>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Which customers">
        <button type="button" className="chip" aria-pressed={!found} onClick={() => (setText(""), setEveryone(false))}>Who owes</button>
        <button type="button" className="chip" aria-pressed={!!found} onClick={() => setEveryone(true)}>Everyone ({all.length})</button>
      </div>
      {found ? (
        found.length ? (
          <div className="list">
            {found.map((c) => (
              <Link key={c.id} href={`/customers/${c.id}`} className="row">
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{c.name}</span><span className="hint block">{[phoneText(c.phone), c.address].filter(Boolean).join(", ")}</span></span>
                <span className={`shrink-0 text-right ${c.balance > 0 ? "font-semibold" : "text-muted"}`}>{owesText(c.balance)}</span>
              </Link>
            ))}
          </div>
        ) : <Empty>{text.trim() ? "No customer matches" : "No customers yet"}</Empty>
      ) : (
        <>
          <div className="card">
            <p className="hint">Customers owe</p><p className="text-3xl font-semibold tabular-nums">{inr(sum((d) => d.balance))}</p>
            <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4" role="group" aria-label="How old the dues are">
              {AGES.map(([k, name]) => (
                <button key={k} type="button" className="chip h-auto flex-col items-start rounded-xl py-1.5" aria-pressed={age === k} onClick={() => setAge(age === k ? "" : k)}>
                  <span className="text-[14px]">{name}</span><span className="font-semibold tabular-nums">{inr(sum((d) => d.aged[k]))}</span>
                </button>
              ))}
            </div>
          </div>
          {rows.length ? (
            <>
              <div className="list md:hidden">
                {rows.map((d) => (
                  <Link key={d.id} href={`/customers/${d.id}`} className="row">
                    <span className="min-w-0 flex-1"><span className="block truncate font-medium">{d.name}</span>
                      <span className="hint block">{d.lastPaid ? `Last paid ${showDay(d.lastPaid, today)}` : "Never paid yet"}</span></span>
                    <span className="text-right"><span className="num block font-semibold">{inr(d.balance)}</span><span className={`tag ${d.aged.oldestDays > 60 ? "tag-warn" : ""}`}>{d.aged.oldestDays} days</span></span>
                  </Link>
                ))}
              </div>
              <div className="list max-md:hidden">
                <table className="table">
                  <thead><tr><th>Customer</th><th>Last paid</th>{AGES.map(([k, n]) => <th key={k} className="num">{n}</th>)}<th className="num">Owes</th></tr></thead>
                  <tbody>
                    {rows.map((d) => (
                      <tr key={d.id} className="hover:bg-page">
                        <td><Link className="font-medium text-blue underline underline-offset-2" href={`/customers/${d.id}`}>{d.name}</Link><span className="hint block">{phoneText(d.phone)}</span></td>
                        <td>{d.lastPaid ? showDay(d.lastPaid, today) : "Never"}</td>
                        {AGES.map(([k]) => <td key={k} className={`num ${k === "older" && d.aged[k] ? "font-semibold text-orange" : ""}`}>{d.aged[k] ? rupees(d.aged[k]) : ""}</td>)}
                        <td className="num font-semibold">{inr(d.balance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : <Empty>{age ? "Nobody has dues this old" : "Nobody owes anything"}</Empty>}
        </>
      )}
    </>
  );
}
