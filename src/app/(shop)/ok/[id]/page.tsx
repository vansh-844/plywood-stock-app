import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { showTime } from "@/lib/dates";
import { count } from "@/lib/labels";
import { inr } from "@/lib/money";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { approval } from "@/server/queries";
import { Empty, Head, Note } from "@/ui/bits";
import { Approvals } from "../../today/approvals";

export const metadata: Metadata = { title: "Override request" };

/** Behind the link a worker sends. The link only opens the request: the answer needs the owner to be signed in. */
export default async function Page({ params }: PageProps<"/ok/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { a, owner } = await read(async (ctx) => ({ a: isOwner(ctx) ? await approval(ctx, id) : null, owner: isOwner(ctx) }));
  if (!owner) return <div className="page max-w-[640px]"><Head title="Override request" back="/sales" /><Empty icon="lock">Only the owner can open this. Sign out, then sign in as the owner.</Empty></div>;
  if (!a) notFound();
  return (
    <div className="page max-w-[640px]">
      <Head title="Override request" sub={`From ${a.by}, ${showTime(a.at)}`} back="/today" />
      {a.status === "waiting" ? <Approvals waiting={[a]} /> : (
        <>
          <p className="text-[17px] font-medium">{a.headline}. {a.facts}</p>
          <Note kind={a.status === "refused" ? "warn" : "good"} role="status">{a.status === "refused" ? (a.decidedBy ? `Denied by ${a.decidedBy}` : "Taken back. A newer request replaced this one") : a.status === "allowed" ? `Allowed by ${a.decidedBy}. ${a.by} can save the bill now` : "Allowed, and the bill is saved"}</Note>
        </>
      )}
      {a.customerId && (
        <dl className="panel totals">
          <dt>Party</dt><dd className="font-bold!"><Link className="underline underline-offset-4" href={`/customers/${a.customerId}`}>{a.name}</Link></dd>
          <dt>Owes now</dt><dd>{inr(a.balance!)}</dd>
          <dt>Credit limit</dt><dd>{inr(a.creditLimit!)}</dd>
          <dt>Payment days</dt><dd>{count(a.paymentDays!, "day")}</dd>
          {a.total !== null && <><dt className="sum">This bill</dt><dd className="sum">{inr(a.total)}</dd></>}
        </dl>
      )}
    </div>
  );
}
