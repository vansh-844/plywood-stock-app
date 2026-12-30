"use client";
import { useState } from "react";
import { Field, Note, Problem } from "@/ui/bits";
import { call, useCall } from "@/ui/call";

const NONE = { password: "", next: "" };
export function PasswordForm() {
  const [v, setV] = useState(NONE), [saved, setSaved] = useState(false);
  const { busy, error, run } = useCall();
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => (setV({ ...v, [k]: e.target.value }), setSaved(false));
  return (
    <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), run(async () => (await call("changeAdminPassword", { password: v.password, newPassword: v.next }), setV(NONE), setSaved(true))))}>
      <h2>Change my password</h2>
      <Field label="Current password"><input className="field" type="password" autoComplete="current-password" required value={v.password} onChange={set("password")} /></Field>
      <Field label="New password" hint="At least 12 letters or digits. It opens every shop, so do not use it anywhere else"><input className="field" type="password" autoComplete="new-password" required minLength={12} maxLength={200} value={v.next} onChange={set("next")} /></Field>
      <Problem error={error} />
      {saved && <Note kind="good" role="status">Changed. Other phones and laptops were signed out.</Note>}
      <button className="btn btn-main min-h-[58px] w-full" disabled={busy}>{busy ? "Saving" : "Save"}</button>
    </form>
  );
}
