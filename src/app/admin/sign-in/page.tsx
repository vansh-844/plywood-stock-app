import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentAdmin } from "@/server/auth";
import { AdminSignIn } from "./admin-sign-in";

export const metadata: Metadata = { title: "Super admin" };

export default async function Page() {
  if (await currentAdmin()) redirect("/admin");
  const { SHOP_HOST, ADMIN_HOST } = process.env;
  return <main className="mx-auto w-full max-w-md space-y-6 px-4 pt-10 pb-10"><h1 className="text-center text-[28px]">Super admin</h1><AdminSignIn shopSignIn={SHOP_HOST && ADMIN_HOST ? `//${SHOP_HOST}/sign-in` : "/sign-in"} /></main>;
}
