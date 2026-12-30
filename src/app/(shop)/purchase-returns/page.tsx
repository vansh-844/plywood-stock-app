import type { Metadata } from "next";
import { today } from "@/lib/dates";
import { read, signedIn } from "@/server/auth";
import { purchaseReturns } from "@/server/queries";
import { readListing } from "@/ui/listing";
import { Returns } from "@/ui/returns";

export const metadata: Metadata = { title: "Purchase returns" };

export default async function Page({ searchParams }: PageProps<"/purchase-returns">) {
  const f = readListing(await searchParams, today(), false);
  await signedIn({ owner: true });
  return <Returns kind="purchase" owner f={f} load={() => read((ctx) => purchaseReturns(ctx, f), { owner: true })} />;
}
