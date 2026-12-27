"use client";
import { useState } from "react";
import { Field, Problem } from "@/ui/bits";
import { call, useCall } from "@/ui/call";

type Way = "names" | "code" | "owner";
// A full load, so nothing from the last person stays on the screen
// eslint-disable-next-line @next/next/no-location-assign-relative-destination
const open = () => location.assign("/");

export function SignIn({ shop }: { shop: { name: string; people: { id: string; name: string; role: string }[] } | null }) {
  const [way, setWay] = useState<Way>(shop?.people.length ? "names" : shop ? "owner" : "code");
  const [who, setWho] = useState<{ id: string; name: string } | null>(null), [pin, setPin] = useState("");
  const [phone, setPhone] = useState(""), [password, setPassword] = useState(""), [label, setLabel] = useState(""), [code, setCode] = useState("");
  const { busy, error, setError, run } = useCall();
  const go = (w: Way) => (setWay(w), setError(null), setWho(null), setPin(""));
  const type = (k: string) => (setError(null), setPin(k === "⌫" ? pin.slice(0, -1) : (pin + k).slice(0, 6)));

  return (
    <div className="space-y-6">
      <h1 className="text-center text-[28px]">{shop?.name ?? "Shop"}</h1>
      {way === "names" && !who && (
        <section className="space-y-3"><h2>Who are you?</h2>
          <div className="grid gap-3">{shop!.people.map((p) => <button key={p.id} type="button" className="btn min-h-16 text-xl" onClick={() => setWho(p)}>{p.name}</button>)}</div>
        </section>
      )}
      {way === "names" && who && (
        <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), run(async () => {
          try { await call("signInPin", { userId: who.id, pin }); open(); } catch (x) { setPin(""); throw x; }
        }))}>
          <div className="flex items-center justify-between"><h2>{who.name}, type your PIN</h2><button type="button" className="link" onClick={() => go("names")}>Not you?</button></div>
          <input className="field min-h-16 text-center text-3xl tracking-[0.4em]" type="password" inputMode="none" aria-label="PIN" autoComplete="off" autoFocus value={pin} maxLength={6} onChange={(e) => (setPin(e.target.value.replace(/\D/g, "")), setError(null))} />
          <Problem error={error} />
          <div className="grid grid-cols-3 gap-2">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0"].map((k) => <button key={k} type="button" className="btn min-h-16 text-2xl" aria-label={k === "⌫" ? "Delete" : k} onClick={() => type(k)}>{k}</button>)}
            <button className="btn btn-main min-h-16 px-2" disabled={busy || pin.length < 4}>{busy ? "Wait" : "Open"}</button>
          </div>
        </form>
      )}
      {way === "code" && (
        <form className="card space-y-4" onSubmit={(e) => (e.preventDefault(), run(async () => (await call("addThisDevice", { code }), location.reload())))}>
          <h2>Add this phone or laptop</h2>
          <p>Ask the owner for a code. They find it under their name, then People and phones.</p>
          <Field label="Code"><input className="field text-center text-2xl uppercase tracking-widest" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="characters" maxLength={12} /></Field>
          <Problem error={error} />
          <button className="btn btn-main w-full" disabled={busy || code.trim().length < 8}>{busy ? "Checking" : "Add"}</button>
        </form>
      )}
      {way === "owner" && (
        <form className="card space-y-4" onSubmit={(e) => (e.preventDefault(), run(async () => (await call("signInOwner", { phone, password, label }), open())))}>
          <h2>Owner sign in</h2>
          <Field label="Phone number"><input className="field" type="tel" autoComplete="username" value={phone} onChange={(e) => setPhone(e.target.value)} required /></Field>
          <Field label="Password"><input className="field" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
          {!shop && <Field label="Name for this phone or laptop" hint="Like Counter laptop. After this, workers can sign in on it with their PIN"><input className="field" maxLength={60} value={label} onChange={(e) => setLabel(e.target.value)} /></Field>}
          <Problem error={error} />
          <button className="btn btn-main w-full" disabled={busy}>{busy ? "Checking" : "Sign in"}</button>
        </form>
      )}
      <div className="flex flex-col items-center">
        {way !== "owner" && <button type="button" className="link" onClick={() => go("owner")}>Owner: sign in with phone and password</button>}
        {way === "owner" && <button type="button" className="link" onClick={() => go(shop?.people.length ? "names" : "code")}>{shop?.people.length ? "Back to names" : "I have a code from the owner"}</button>}
      </div>
    </div>
  );
}
