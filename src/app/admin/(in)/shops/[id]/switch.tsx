"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Problem } from "@/ui/bits";
import { call, useCall } from "@/ui/call";
import { Confirm } from "@/ui/dialog";
import { Pic } from "@/ui/icons";

export function Switch({ shopId, name, active }: { shopId: string; name: string; active: boolean }) {
  const router = useRouter();
  const { busy, error, run } = useCall();
  const [sure, setSure] = useState(false);
  const save = () => run(async () => (await call("setShopActive", { shopId, active: !active }), router.refresh()));
  return (
    <section className="panel space-y-4">
      <div className="flex gap-3"><Pic name="power" /><div className="min-w-0 flex-1"><h2>{active ? "Switch off this shop" : "This shop is switched off"}</h2>
        <p className="mt-1">{active ? "Then its owner and workers cannot sign in. Nothing is deleted, and you can switch it on again." : "Its owner and workers cannot sign in. Everything is kept, and you can still open it."}</p></div></div>
      <Problem error={error} />
      <button type="button" className={`btn w-full ${active ? "btn-big btn-bad" : "btn-main"}`} disabled={busy} onClick={() => (active ? setSure(true) : save())}>{busy ? "Saving" : active ? "Switch off" : "Switch on"}</button>
      {sure && <Confirm title={`Switch off ${name}?`} button="Switch off" onYes={save} onClose={() => setSure(false)}>Its owner and workers are signed out and cannot sign in until you switch it on again. Nothing is deleted.</Confirm>}
    </section>
  );
}
