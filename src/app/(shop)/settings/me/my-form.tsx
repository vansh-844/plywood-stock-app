"use client";
import { useState } from "react";
import { Field, Note, Problem } from "@/ui/bits";
import { call, useCall } from "@/ui/call";

const NONE = { password: "", pin: "", next: "" };
export function MyForm() {
  const [v, setV] = useState(NONE), [saved, setSaved] = useState(false);
  const { busy, error, run } = useCall();
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => (setV({ ...v, [k]: k === "pin" ? e.target.value.replace(/\D/g, "") : e.target.value }), setSaved(false));
  return (
    <form className="page" onSubmit={(e) => (e.preventDefault(), run(async () => (await call("changeMySecrets", { password: v.password, newPin: v.pin || null, newPassword: v.next || null }), setV(NONE), setSaved(true))))}>
      <Field label="Current password"><input className="field" type="password" autoComplete="current-password" required value={v.password} onChange={set("password")} /></Field>
      <Field label="New PIN" hint="4 to 6 digits. You type it on a worker's screen to say yes"><input className="field" type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={v.pin} onChange={set("pin")} /></Field>
      <Field label="New password" hint="At least 8 letters or digits"><input className="field" type="password" autoComplete="new-password" minLength={8} value={v.next} onChange={set("next")} /></Field>
      <Problem error={error} />
      {saved && <Note kind="good" role="status">Changed</Note>}
      <div className="bar"><button className="btn btn-main" disabled={busy || !v.password || (!v.pin && !v.next)}>{busy ? "Saving" : "Save"}</button></div>
    </form>
  );
}
