import type { Metadata } from "next";
import { today } from "@/lib/dates";
import { read, signedIn } from "@/server/auth";
import { isOwner } from "@/server/context";
import { saleReturns } from "@/server/queries";
import { readListing } from "@/ui/listing";
import { Returns } from "@/ui/returns";

export const metadata: Metadata = { title: "Sale returns" };

export default async function Page({ searchParams }: PageProps<"/returns">) {
  const f = readListing(await searchParams, today(), false), owner = isOwner(await signedIn());
  return <Returns kind="sale" owner={owner} f={f} load={() => read((ctx) => saleReturns(ctx, f))} />;
}
