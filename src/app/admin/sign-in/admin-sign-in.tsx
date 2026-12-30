"use client";
import Link from "next/link";
import { useState } from "react";
import { Field, Problem } from "@/ui/bits";
import { call, useCall } from "@/ui/call";

export function AdminSignIn({ shopSignIn }: { shopSignIn: string }) {
  const [phone, setPhone] = useState(""), [password, setPassword] = useState("");
  const { busy, error, run } = useCall();
  return (
    <>
      <form className="flex flex-col gap-4" onSubmit={(e) => (e.preventDefault(), run(async () => {
        await call("signInAdmin", { phone, password });
        // A full load, so nothing from the last person stays on the screen
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        location.assign("/admin");
      }))}>
        <div><h1 className="text-[30px]">Super admin</h1><p className="mt-1.5 text-[16.5px] text-muted">For the person who looks after all the shops.</p></div>
        <Field label="Phone number"><input className="field" type="tel" autoComplete="username" value={phone} onChange={(e) => setPhone(e.target.value)} required /></Field>
        <Field label="Password"><input className="field" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
        <Problem error={error} />
        <button className="btn btn-main min-h-[60px] w-full" disabled={busy}>{busy ? "Checking" : "Sign in"}</button>
      </form>
      <div className="mt-auto flex justify-center md:mt-0"><Link className="link" href={shopSignIn}>I work in a shop</Link></div>
    </>
  );
}
