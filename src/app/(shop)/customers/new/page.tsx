import type { Metadata } from "next";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { shop } from "@/server/queries";
import { Head } from "@/ui/bits";
import { NewParty } from "../edit-customer";

export const metadata: Metadata = { title: "New party" };

export default async function Page({ searchParams }: PageProps<"/customers/new">) {
  const p = await searchParams;
  const { s, owner } = await read(async (ctx) => ({ s: await shop(ctx), owner: isOwner(ctx) }));
  return <div className="page max-w-[640px]"><Head title="New party" back="/customers" /><NewParty owner={owner} shop={s} supplier={p.kind === "supplier"} /></div>;
}
