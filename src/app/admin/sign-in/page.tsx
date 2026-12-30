import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentAdmin } from "@/server/auth";
import { Front } from "@/ui/front";
import { AdminSignIn } from "./admin-sign-in";

export const metadata: Metadata = { title: "Super admin" };

export default async function Page() {
  if (await currentAdmin()) redirect("/admin");
  const { SHOP_HOST, ADMIN_HOST } = process.env;
  return <Front admin name="All shops"><AdminSignIn shopSignIn={SHOP_HOST && ADMIN_HOST ? `//${SHOP_HOST}/sign-in` : "/sign-in"} /></Front>;
}
