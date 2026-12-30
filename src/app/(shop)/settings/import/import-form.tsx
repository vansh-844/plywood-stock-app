"use client";
import Link from "next/link";
import { useState } from "react";
import { count } from "@/lib/labels";
import { Field, Note, Problem } from "@/ui/bits";
import { call, useCall, type Out } from "@/ui/call";
import { Icon } from "@/ui/icons";

type Kind = "products" | "customers";
const NAME: Record<Kind, string> = { products: "Items and stock", customers: "Customers and dues" };

/** Checks the whole sheet first. Only a sheet with no mistakes can be saved. */
export function ImportForm() {
  const [kind, setKind] = useState<Kind>("products"), [text, setText] = useState(""), [file, setFile] = useState(""), [result, setResult] = useState<Out<"importSheet"> | null>(null);
  const { busy, error, setError, run } = useCall();
  const change = (t: string) => (setText(t), setFile(""), setResult(null), setError(null));
  const send = (save: boolean) => run(async () => setResult(await call("importSheet", { kind, text, save })));
  if (result?.saved)
    return (
      <div className="space-y-4">
        <Note kind="good" role="status">Saved {result.summary}.</Note>
        <div className="grid gap-2.5"><Link className="btn btn-main" href={kind === "products" ? "/stock" : "/customers"}>See them</Link><button type="button" className="btn btn-big" onClick={() => change("")}>Upload another</button></div>
      </div>
    );
  const steps = [
    <><a className="font-semibold underline underline-offset-4" href={`/api/files/example/${kind}`} download>Download the example sheet</a> and open it in Excel.</>,
    <>Fill it in with your own {kind === "products" ? "items, one row for each size" : "customers and what they owe"}. Keep the first row.</>,
    <>Copy the rows in Excel and paste them here, or save as CSV and choose the file.</>,
  ];
  return (
    <div className="space-y-5">
      <div className="seg" role="group" aria-label="What">{(["products", "customers"] as const).map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => (setKind(k), setResult(null), setError(null))}>{NAME[k]}</button>)}</div>
      <ol className="space-y-3.5">
        {steps.map((s, i) => <li key={i} className="flex gap-3"><span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-[9px] bg-soft2 text-[14.5px] font-bold">{i + 1}</span><span className="min-w-0 flex-1 pt-0.5">{s}</span></li>)}
      </ol>
      <Field label="Paste the rows"><textarea className="field font-mono text-[15px]" rows={7} value={text} onChange={(e) => change(e.target.value)} spellCheck={false} /></Field>
      <label className="relative block"><span className="label">Or choose a CSV file</span>
        <input type="file" accept=".csv,.tsv,.txt,text/csv" className="peer absolute inset-0 cursor-pointer opacity-0" onChange={async (e) => { const f = e.target.files?.[0]; if (f) (change(await f.text()), setFile(f.name)); }} />
        <span aria-hidden className="btn btn-big w-full outline-offset-2 peer-focus-visible:outline-3 peer-focus-visible:outline-focus"><Icon name="up2" /><span className="truncate">{file || "Choose a file"}</span></span>
      </label>
      <Problem error={error} />
      {result && (result.problemCount ? (
        <Note role="alert"><p>{count(result.problemCount, "row")} to fix. Nothing is saved yet.</p><ul className="mt-1.5 space-y-1 font-medium">{result.problems.map((p, i) => <li key={i}>Row {p.row}: {p.text}</li>)}</ul>{result.problemCount > result.problems.length && <p className="mt-1.5">And {result.problemCount - result.problems.length} more</p>}</Note>
      ) : <Note kind="good" role="status">Everything is right: {result.summary}. Press Save to add them.</Note>)}
      {result && !result.problemCount ? <button type="button" className="btn btn-main min-h-[58px] w-full" disabled={busy} onClick={() => send(true)}>{busy ? "Saving" : `Save ${result.summary}`}</button>
        : <button type="button" className="btn btn-main min-h-[58px] w-full" disabled={busy || !text.trim()} onClick={() => send(false)}>{busy ? "Checking" : "Check the sheet"}</button>}
    </div>
  );
}
