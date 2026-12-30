import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { read } from "@/server/auth";
import { purchase } from "@/server/queries";
import { PurchaseReturnForm } from "./purchase-return-form";

export const metadata: Metadata = { title: "Send items back" };

export default async function Page({ params }: PageProps<"/purchases/[id]/return">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const p = await read((ctx) => purchase(ctx, id), { owner: true });
  if (!p) notFound();
  if (p.status !== "ok") redirect(`/purchases/${id}`);
  return <PurchaseReturnForm p={p} />;
}
