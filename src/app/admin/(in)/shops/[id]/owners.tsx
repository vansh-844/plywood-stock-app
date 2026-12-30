"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { phoneText } from "@/lib/labels";
import type { OwnerRow } from "@/server/admin";
import { Empty, Field, H2, Note, Problem, Words } from "@/ui/bits";
import { call, useCall } from "@/ui/call";
import { Dialog } from "@/ui/dialog";
import { Avatar, Icon } from "@/ui/icons";

export function Owners({ shopId, owners }: { shopId: string; owners: OwnerRow[] }) {
  const router = useRouter();
  const [edit, setEdit] = useState<OwnerRow | "new" | null>(null), [saved, setSaved] = useState("");
  return (
    <section className="space-y-2">
      <H2 right={<button type="button" className="btn" onClick={() => setEdit("new")}><Icon name="plus" size={19} />Add an owner</button>}>Owners</H2>
      {saved && <Note kind="good" role="status">{saved}</Note>}
      {owners.length ? <div className="list">{owners.map((o) => (
        <button key={o.id} type="button" className="row" onClick={() => setEdit(o)}>
          <Avatar name={o.name} /><Words name={o.name} sub={phoneText(o.phone)} tags={!o.active && <span className="tag">Cannot sign in</span>} /><Icon name="next" size={18} weight={2.2} className="text-muted" />
        </button>
      ))}</div> : <Empty icon="user">No owner yet</Empty>}
      <p className="hint">Forgot their password? Open the owner and set a new one.</p>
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
      {o && <label className="flex min-h-12 items-center gap-3 font-medium"><input type="checkbox" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} />Can sign in</label>}
      <Problem error={error} />
      <button className="btn btn-main min-h-[58px] w-full" disabled={busy}>{busy ? "Saving" : "Save"}</button>
    </form>
  );
}
