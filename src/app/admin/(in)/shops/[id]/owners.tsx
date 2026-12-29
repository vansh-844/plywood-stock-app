"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { phoneText } from "@/lib/labels";
import type { OwnerRow } from "@/server/admin";
import { Empty, Field, Problem } from "@/ui/bits";
import { call, useCall } from "@/ui/call";
import { Dialog } from "@/ui/dialog";

export function Owners({ shopId, owners }: { shopId: string; owners: OwnerRow[] }) {
  const router = useRouter();
  const [edit, setEdit] = useState<OwnerRow | "new" | null>(null), [saved, setSaved] = useState("");
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between"><h2>Owners</h2><button type="button" className="btn" onClick={() => setEdit("new")}>Add an owner</button></div>
      {saved && <p role="status" className="good">{saved}</p>}
      {owners.length ? <div className="list">{owners.map((o) => (
        <button key={o.id} type="button" className="row" onClick={() => setEdit(o)}>
          <span className="flex-1"><span className="block font-medium">{o.name}</span><span className="hint block">{phoneText(o.phone)}</span></span>
          {!o.active && <span className="tag">Cannot sign in</span>}<span className="font-semibold text-blue">Change</span>
        </button>
      ))}</div> : <Empty>No owner yet</Empty>}
      <p className="hint">Forgot their password? Press Change and set a new one.</p>
      {edit && <Dialog title={edit === "new" ? "New owner" : edit.name} onClose={() => setEdit(null)}>
        <OwnerForm shopId={shopId} o={edit === "new" ? null : edit} onSaved={(name) => (setEdit(null), setSaved(`Saved ${name}`), router.refresh())} />
      </Dialog>}
    </section>
  );
}

function OwnerForm({ shopId, o, onSaved }: { shopId: string; o: OwnerRow | null; onSaved: (name: string) => void }) {
  const [v, setV] = useState({ name: o?.name ?? "", phone: o?.phone ?? "", password: "", pin: "", active: o?.active ?? true });
  const { busy, error, run } = useCall();
  const set = (k: "name" | "phone" | "password" | "pin") => (e: { target: { value: string } }) => setV({ ...v, [k]: k === "pin" ? e.target.value.replace(/\D/g, "") : e.target.value });
  return (
    <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), run(async () => (await call("saveOwner", { shopId, id: o?.id ?? null, name: v.name, phone: v.phone, password: v.password || null, pin: v.pin || null, active: v.active }), onSaved(v.name.trim()))))}>
      <Field label="Name"><input className="field" required maxLength={120} autoComplete="off" value={v.name} onChange={set("name")} /></Field>
      <Field label="Phone number" hint="They sign in with this"><input className="field" type="tel" required maxLength={16} autoComplete="off" value={v.phone} onChange={set("phone")} /></Field>
      <Field label={o ? "New password, only if they forgot it" : "Password"} hint={o ? "At least 8 letters or digits. It signs them out everywhere" : "At least 8 letters or digits"}><input className="field" required={!o} minLength={8} maxLength={200} autoComplete="off" autoCapitalize="none" spellCheck={false} value={v.password} onChange={set("password")} /></Field>
      <Field label={o ? "New PIN, only if they forgot it" : "PIN, 4 to 6 digits"}><input className="field" inputMode="numeric" required={!o} minLength={4} maxLength={6} autoComplete="off" value={v.pin} onChange={set("pin")} /></Field>
      {o && <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} />Can sign in</label>}
      <Problem error={error} />
      <button className="btn btn-main w-full" disabled={busy}>{busy ? "Saving" : "Save"}</button>
    </form>
  );
}
