import type { Metadata } from "next";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { catalogue, suppliers } from "@/server/queries";
import { PurchaseForm } from "./purchase-form";

export const metadata: Metadata = { title: "New purchase" };

export default async function Page() {
  return <PurchaseForm {...await read(async (ctx) => ({ items: await catalogue(ctx), suppliers: await suppliers(ctx), owner: isOwner(ctx), today: ctx.today }))} />;
}
