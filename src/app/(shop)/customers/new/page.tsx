import type { Metadata } from "next";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { shop } from "@/server/queries";
import { Head } from "@/ui/bits";
import { EditCustomer } from "../edit-customer";

export const metadata: Metadata = { title: "New customer" };

export default async function Page() {
  const { s, owner } = await read(async (ctx) => ({ s: await shop(ctx), owner: isOwner(ctx) }));
  return <div className="mx-auto w-full max-w-xl space-y-4"><Head title="New customer" back="/customers" /><EditCustomer start={{}} owner={owner} shopState={s.stateCode} defaultLimit={s.defaultCreditLimit} /></div>;
}
