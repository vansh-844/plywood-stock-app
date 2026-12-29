import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentAdmin, currentUser, deviceShop } from "@/server/auth";
import { SignIn } from "./sign-in";

export const metadata: Metadata = { title: "Sign in" };

export default async function Page() {
  if (await currentUser()) redirect("/");
  if (await currentAdmin()) redirect("/admin");
  const shop = await deviceShop();
  return <main className="mx-auto w-full max-w-md px-4 pt-10 pb-10"><SignIn shop={shop && { name: shop.name, people: shop.people }} /></main>;
}
