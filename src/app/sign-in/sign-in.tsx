"use client";
import { useState } from "react";
import { Field, Problem } from "@/ui/bits";
import { call, useCall } from "@/ui/call";
import { Avatar, Icon } from "@/ui/icons";

const H1 = "text-[29px]";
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
    <>
      {way === "names" && !who && (
        <>
          <h1 className={H1}>Who are you?</h1>
          <div className="grid gap-2.5">{shop!.people.map((p) => <button key={p.id} type="button" className="flex min-h-[72px] items-center gap-3.5 rounded-[18px] bg-soft px-4 text-left text-xl font-bold hover:bg-soft2" onClick={() => setWho(p)}><Avatar name={p.name} size={48} /><span className="min-w-0 flex-1 break-words">{p.name}</span><Icon name="next" weight={2.2} /></button>)}</div>
        </>
      )}
      {way === "names" && who && (
        <form className="flex flex-col gap-4" onSubmit={(e) => (e.preventDefault(), run(async () => {
          try { await call("signInPin", { userId: who.id, pin }); open(); } catch (x) { setPin(""); throw x; }
        }))}>
          <div className="flex items-center gap-3.5"><Avatar name={who.name} size={52} /><div className="min-w-0 flex-1"><h1 className="text-2xl">{who.name}, type your PIN</h1><button type="button" className="link -mb-2" onClick={() => go("names")}>Not you?</button></div></div>
          <div className="relative rounded-2xl py-3.5 outline-offset-2 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-focus">
            <input className="absolute inset-0 size-full opacity-0" type="password" inputMode="none" aria-label="PIN" autoComplete="off" autoFocus value={pin} maxLength={6} onChange={(e) => (setPin(e.target.value.replace(/\D/g, "")), setError(null))} />
            <div aria-hidden className="flex justify-center gap-4">{[0, 1, 2, 3, 4, 5].map((i) => <span key={i} className={`size-[18px] rounded-full ${i < pin.length ? "bg-ink" : "bg-edge"}`} />)}</div>
          </div>
          <Problem error={error} />
          <div className="grid grid-cols-3 gap-2.5">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0"].map((k) => <button key={k} type="button" className={`flex min-h-[68px] items-center justify-center rounded-[20px] text-[27px] font-bold hover:bg-soft2 ${k === "⌫" ? "" : "bg-soft"}`} aria-label={k === "⌫" ? "Delete" : k} onClick={() => type(k)}>{k === "⌫" ? <Icon name="del" size={28} weight={1.9} /> : k}</button>)}
            <button className="btn btn-main min-h-[68px] rounded-[20px] px-2 text-lg" disabled={busy || pin.length < 4}>{busy ? "Wait" : "Open"}</button>
          </div>
        </form>
      )}
      {way === "code" && (
        <form className="flex flex-col gap-4" onSubmit={(e) => (e.preventDefault(), run(async () => (await call("addThisDevice", { code }), location.reload())))}>
          <h1 className={H1}>Add this phone or laptop</h1>
          <p className="text-[16.5px]">Ask the owner for a code. They find it under their name, then People and phones.</p>
          <Field label="Code"><input className="field min-h-[68px] text-center text-[26px] font-bold tracking-[0.14em] uppercase" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="characters" maxLength={12} /></Field>
          <Problem error={error} />
          <button className="btn btn-main min-h-[60px] w-full" disabled={busy || code.trim().length < 8}>{busy ? "Checking" : "Add"}</button>
        </form>
      )}
      {way === "owner" && (
        <form className="flex flex-col gap-4" onSubmit={(e) => (e.preventDefault(), run(async () => (await call("signInOwner", { phone, password, label }), open())))}>
          <h1 className={H1}>Owner sign in</h1>
          <Field label="Phone number"><input className="field" type="tel" autoComplete="username" value={phone} onChange={(e) => setPhone(e.target.value)} required /></Field>
          <Field label="Password"><input className="field" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
          {!shop && <Field label="Name for this phone or laptop" hint="Like Counter laptop. After this, workers can sign in on it with their PIN"><input className="field" maxLength={60} value={label} onChange={(e) => setLabel(e.target.value)} /></Field>}
          <Problem error={error} />
          <button className="btn btn-main min-h-[60px] w-full" disabled={busy}>{busy ? "Checking" : "Sign in"}</button>
        </form>
      )}
      <div className="mt-auto flex justify-center pt-2 md:mt-0">
        {way !== "owner" && <button type="button" className="link" onClick={() => go("owner")}>Owner: sign in with phone and password</button>}
        {way === "owner" && <button type="button" className="link" onClick={() => go(shop?.people.length ? "names" : "code")}>{shop?.people.length ? "Back to names" : "I have a code from the owner"}</button>}
      </div>
    </>
  );
}
