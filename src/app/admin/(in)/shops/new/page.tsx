import type { Metadata } from "next";
import { readAsAdmin } from "@/server/auth";
import { Head } from "@/ui/bits";
import { NewShop } from "./new-shop";

export const metadata: Metadata = { title: "New shop" };

export default async function Page() {
  await readAsAdmin(async () => null);
  return <><Head title="New shop" back="/admin" /><NewShop /></>;
}
