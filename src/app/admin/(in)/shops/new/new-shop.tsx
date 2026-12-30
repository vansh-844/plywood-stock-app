"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { STATES } from "@/lib/gst";
import { Field, Problem } from "@/ui/bits";
import { call, newId, useCall } from "@/ui/call";

export function NewShop() {
  const router = useRouter();
  const [requestId] = useState(newId);
  const [v, setV] = useState({ name: "", stateCode: "", ownerName: "", phone: "", password: "", pin: "" });
  const { busy, error, run } = useCall();
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: k === "pin" ? e.target.value.replace(/\D/g, "") : e.target.value });
  return (
    <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), run(async () => {
      const { id } = await call("createShop", { requestId, ...v });
      router.replace(`/admin/shops/${id}?new=1`);
    }))}>
      <section className="panel space-y-4">
        <h2>The shop</h2>
        <Field label="Shop name"><input className="field" required maxLength={120} autoComplete="off" value={v.name} onChange={set("name")} /></Field>
        <Field label="State"><select className="field" required value={v.stateCode} onChange={set("stateCode")}><option value="">Choose</option>{Object.entries(STATES).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></Field>
      </section>
      <section className="panel space-y-4">
        <h2>Its owner</h2>
        <Field label="Owner's name"><input className="field" required maxLength={120} autoComplete="off" value={v.ownerName} onChange={set("ownerName")} /></Field>
        <Field label="Owner's phone number" hint="They sign in with this"><input className="field" type="tel" required maxLength={16} autoComplete="off" value={v.phone} onChange={set("phone")} /></Field>
        <Field label="Password for the owner" hint="At least 8 letters or digits. Tell it to the owner. They can change it later"><input className="field" required minLength={8} maxLength={200} autoComplete="off" autoCapitalize="none" spellCheck={false} value={v.password} onChange={set("password")} /></Field>
        <Field label="PIN for the owner" hint="4 to 6 digits. For saying yes on a worker's screen"><input className="field" inputMode="numeric" required minLength={4} maxLength={6} autoComplete="off" value={v.pin} onChange={set("pin")} /></Field>
      </section>
      <Problem error={error} />
      <button className="btn btn-main min-h-[60px] w-full" disabled={busy}>{busy ? "Saving" : "Create shop"}</button>
    </form>
  );
}
