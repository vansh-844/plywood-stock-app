import type { Metadata } from "next";
import { read } from "@/server/auth";
import { productWords } from "@/server/queries";
import { Head } from "@/ui/bits";
import { ProductForm } from "../product-form";

export const metadata: Metadata = { title: "New item" };

export default async function Page() {
  const words = await read(productWords, { owner: true });
  return <div className="page max-w-[760px]"><Head title="New item" back="/stock" /><ProductForm words={words} /></div>;
}
