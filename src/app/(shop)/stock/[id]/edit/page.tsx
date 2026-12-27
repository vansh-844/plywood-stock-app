import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { read } from "@/server/auth";
import { product, productWords } from "@/server/queries";
import { Head } from "@/ui/bits";
import { ProductForm } from "../../product-form";

export const metadata: Metadata = { title: "Change item" };

export default async function Page({ params }: PageProps<"/stock/[id]/edit">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { p, words } = await read(async (ctx) => ({ p: await product(ctx, id), words: await productWords(ctx) }), { owner: true });
  if (!p) notFound();
  return <div className="mx-auto w-full max-w-2xl space-y-4"><Head title="Change item" back={`/stock/${id}`} /><ProductForm item={p} words={words} /></div>;
}
