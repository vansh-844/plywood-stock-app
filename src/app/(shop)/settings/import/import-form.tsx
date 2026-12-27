"use client";
import Link from "next/link";
import { useState } from "react";
import { count } from "@/lib/labels";
import { Field, Problem } from "@/ui/bits";
import { call, useCall, type Out } from "@/ui/call";

type Kind = "products" | "customers";
const NAME: Record<Kind, string> = { products: "Items and stock", customers: "Customers and dues" };

/** Checks the whole sheet first. Only a sheet with no mistakes can be saved. */
export function ImportForm() {
  const [kind, setKind] = useState<Kind>("products"), [text, setText] = useState(""), [result, setResult] = useState<Out<"importSheet"> | null>(null);
  const { busy, error, setError, run } = useCall();
  const change = (t: string) => (setText(t), setResult(null), setError(null));
  const send = (save: boolean) => run(async () => setResult(await call("importSheet", { kind, text, save })));
  if (result?.saved)
    return <div className="card space-y-4"><p role="status" className="good">Saved {result.summary}.</p><Link className="btn" href={kind === "products" ? "/stock" : "/customers"}>See them</Link> <button type="button" className="btn" onClick={() => change("")}>Upload another</button></div>;
  return (
    <div className="card space-y-4">
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="What">{(["products", "customers"] as const).map((k) => <button key={k} type="button" className="chip rounded-xl" aria-pressed={kind === k} onClick={() => (setKind(k), setResult(null), setError(null))}>{NAME[k]}</button>)}</div>
      <ol className="list-decimal space-y-1 pl-5">
        <li><a className="font-semibold text-blue underline" href={`/api/files/example/${kind}`} download>Download the example sheet</a> and open it in Excel.</li>
        <li>Fill it in with your own {kind === "products" ? "items, one row for each size" : "customers and what they owe"}. Keep the first row.</li>
        <li>Copy the rows in Excel and paste them here, or save as CSV and choose the file.</li>
      </ol>
      <Field label="Paste the rows"><textarea className="field font-mono text-[15px]" rows={7} value={text} onChange={(e) => change(e.target.value)} spellCheck={false} /></Field>
      <Field label="Or choose a CSV file"><input type="file" accept=".csv,.tsv,.txt,text/csv" className="field py-2.5" onChange={async (e) => { const f = e.target.files?.[0]; if (f) change(await f.text()); }} /></Field>
      <Problem error={error} />
      {result && (result.problemCount ? (
        <div className="warn" role="alert"><p>{count(result.problemCount, "row")} to fix. Nothing is saved yet.</p><ul className="mt-2 space-y-1">{result.problems.map((p, i) => <li key={i}>Row {p.row}: {p.text}</li>)}</ul>{result.problemCount > result.problems.length && <p className="mt-2">And {result.problemCount - result.problems.length} more</p>}</div>
      ) : <p role="status" className="good">Everything is right: {result.summary}. Press Save to add them.</p>)}
      {result && !result.problemCount ? <button type="button" className="btn btn-main w-full" disabled={busy} onClick={() => send(true)}>{busy ? "Saving" : `Save ${result.summary}`}</button>
        : <button type="button" className="btn btn-main w-full" disabled={busy || !text.trim()} onClick={() => send(false)}>{busy ? "Checking" : "Check the sheet"}</button>}
    </div>
  );
}
