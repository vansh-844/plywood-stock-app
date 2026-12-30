import type { Metadata } from "next";
import { read } from "@/server/auth";
import { shop } from "@/server/queries";
import { Head } from "@/ui/bits";
import { ShopForm } from "./shop-form";

export const metadata: Metadata = { title: "Shop details" };

export default async function Page() {
  return <div className="page max-w-[680px]"><Head title="Shop details" back="/settings" /><ShopForm shop={await read(shop, { owner: true })} /></div>;
}
