"use client";
import { useState } from "react";
import { fullDay } from "@/lib/dates";
import { inr } from "@/lib/money";
import { Field, More } from "@/ui/bits";
import { Print, Send } from "@/ui/files";

export function Statement({ id, name, phone, shop, balance, first, today }: { id: string; name: string; phone: string; shop: string; balance: number; first: string; today: string }) {
  const [from, setFrom] = useState(first), [to, setTo] = useState(today);
  const url = `/api/files/statement/${id}?from=${from}&to=${to}`, ok = !!from && !!to && from <= to;
  return (
    <More title="Statement and reminder">
      <div className="grid grid-cols-2 gap-2.5">
        <Field label="From"><input type="date" className="field px-2.5 text-[15px]" value={from} max={today} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="To"><input type="date" className="field px-2.5 text-[15px]" value={to} max={today} onChange={(e) => setTo(e.target.value)} /></Field>
      </div>
      {ok ? <div className="flex flex-wrap gap-2.5 [&>button]:flex-1"><Print className="btn btn-white" url={url} />
        <Send className="btn btn-white" url={url} name={`Statement ${name}`} phone={phone} text={`${shop}: your account up to ${fullDay(to)}.${balance > 0 ? ` To pay: ${inr(balance)}.` : ""}`} /></div> : <p className="hint">Choose both dates</p>}
    </More>
  );
}
