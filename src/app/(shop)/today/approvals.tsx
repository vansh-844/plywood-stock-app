"use client";
import { useRouter } from "next/navigation";
import { showTime } from "@/lib/dates";
import type { Waiting } from "@/server/queries";
import { Problem } from "@/ui/bits";
import { call, useCall } from "@/ui/call";
import { Icon } from "@/ui/icons";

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
        <section key={a.id} className="rounded-[18px] bg-pine p-[18px] text-white" aria-label="Waiting for your OK">
          <div className="flex items-start gap-3">
            <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-badge text-ink"><Icon name="clock" size={24} weight={2.2} /></span>
            <div className="min-w-0 flex-1"><h2>{a.headline}</h2><p className="mt-1">{a.facts}</p><p className="mt-0.5 text-[14.5px] text-pine-ink">Asked {showTime(a.at)}</p></div>
          </div>
          <div className="mt-3.5 flex gap-2.5 md:pl-14"><button type="button" className="btn btn-big btn-white max-md:flex-1 md:min-w-28" disabled={busy} onClick={() => decide(a.id, true)}>Allow</button><button type="button" className="btn btn-big btn-glass max-md:flex-1 md:min-w-28" disabled={busy} onClick={() => decide(a.id, false)}>Say no</button></div>
        </section>
      ))}
    </>
  );
}
