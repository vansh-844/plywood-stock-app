import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentAdmin, currentUser, deviceShop } from "@/server/auth";
import { Front } from "@/ui/front";
import { SignIn } from "./sign-in";

export const metadata: Metadata = { title: "Sign in" };

export default async function Page() {
  if (await currentUser()) redirect("/");
  if (await currentAdmin()) redirect("/admin");
  const shop = await deviceShop();
  return <Front name={shop?.name ?? "Shop"}><SignIn shop={shop && { name: shop.name, people: shop.people }} /></Front>;
}
