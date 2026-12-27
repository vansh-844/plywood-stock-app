"use client";
import { useRouter } from "next/navigation";
import { showTime } from "@/lib/dates";
import type { Waiting } from "@/server/queries";
import { Problem } from "@/ui/bits";
import { call, useCall } from "@/ui/call";

export function Approvals({ waiting }: { waiting: Waiting[] }) {
  const router = useRouter();
  const { busy, error, run } = useCall();
  const decide = (id: string, allow: boolean) => run(async () => {
    try { await call("decideApproval", { id, allow }); } finally { router.refresh(); }
  });
  return (
    <>
      <Problem error={error} />
      {waiting.map((a) => (
        <section key={a.id} className="rounded-xl bg-ink p-4 text-white" aria-label="Waiting for your OK">
          <h2>{a.headline}</h2>
          <p className="mt-1">{a.facts}</p><p className="mt-1 text-[15px] text-line">Asked {showTime(a.at)}</p>
          <div className="mt-3 flex gap-3"><button type="button" className="btn min-w-32 border-white text-ink" disabled={busy} onClick={() => decide(a.id, true)}>Allow</button><button type="button" className="btn min-w-32 border-white bg-transparent text-white hover:bg-white/10" disabled={busy} onClick={() => decide(a.id, false)}>Say no</button></div>
        </section>
      ))}
    </>
  );
}
