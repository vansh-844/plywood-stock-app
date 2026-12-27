"use client";
import { useState } from "react";
import { fullDay } from "@/lib/dates";
import { inr } from "@/lib/money";
import { Field } from "@/ui/bits";
import { Print, Send } from "@/ui/files";

export function Statement({ id, name, phone, shop, balance, first, today }: { id: string; name: string; phone: string; shop: string; balance: number; first: string; today: string }) {
  const [from, setFrom] = useState(first), [to, setTo] = useState(today);
  const url = `/api/files/statement/${id}?from=${from}&to=${to}`, ok = !!from && !!to && from <= to;
  return (
    <details className="card">
      <summary className="font-semibold">Statement and reminder</summary>
      <div className="mt-3 space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="From"><input type="date" className="field px-2" value={from} max={today} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="To"><input type="date" className="field px-2" value={to} max={today} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
        {ok ? <div className="flex flex-wrap gap-3 *:flex-1"><Print url={url} />
          <Send url={url} name={`Statement ${name}`} phone={phone} text={`${shop}: your account up to ${fullDay(to)}.${balance > 0 ? ` To pay: ${inr(balance)}.` : ""}`} /></div> : <p className="hint">Choose both dates</p>}
      </div>
    </details>
  );
}
