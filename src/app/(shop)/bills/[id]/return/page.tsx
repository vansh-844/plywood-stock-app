import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { read } from "@/server/auth";
import { mayPayOut } from "@/server/context";
import { bill } from "@/server/queries";
import { ReturnForm } from "./return-form";

export const metadata: Metadata = { title: "Return items" };

export default async function Page({ params }: PageProps<"/bills/[id]/return">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { b, canRefund } = await read(async (ctx) => ({ b: await bill(ctx, id), canRefund: mayPayOut(ctx) }));
  if (!b) notFound();
  if (b.status !== "ok") redirect(`/bills/${id}`);
  return <ReturnForm bill={b} given={b.returns.reduce((a, r) => a + r.total, 0)} canRefund={canRefund} />;
}
