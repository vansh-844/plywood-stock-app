"use client";
import { useRouter } from "next/navigation";
import { Problem } from "@/ui/bits";
import { call, useCall } from "@/ui/call";

export function Switch({ shopId, name, active }: { shopId: string; name: string; active: boolean }) {
  const router = useRouter();
  const { busy, error, run } = useCall();
  const save = () => (!active || window.confirm(`Switch off ${name}? Its owner and workers are signed out and cannot sign in until you switch it on again. Nothing is deleted.`))
    && run(async () => (await call("setShopActive", { shopId, active: !active }), router.refresh()));
  return (
    <section className="card space-y-3">
      <h2>{active ? "Switch off this shop" : "This shop is switched off"}</h2>
      <p>{active ? "Then its owner and workers cannot sign in. Nothing is deleted, and you can switch it on again." : "Its owner and workers cannot sign in. Everything is kept, and you can still open it."}</p>
      <Problem error={error} />
      <button type="button" className={active ? "btn btn-bad" : "btn btn-main"} disabled={busy} onClick={save}>{busy ? "Saving" : active ? "Switch off" : "Switch on"}</button>
    </section>
  );
}
