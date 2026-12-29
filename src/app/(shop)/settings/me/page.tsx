import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { read } from "@/server/auth";
import { Head } from "@/ui/bits";
import { MyForm } from "./my-form";

export const metadata: Metadata = { title: "My PIN and password" };

export default async function Page() {
  if (await read(async (ctx) => ctx.user.role === "admin", { owner: true })) redirect("/admin/me");
  return <div className="mx-auto w-full max-w-md space-y-4"><Head title="My PIN and password" back="/settings" /><MyForm /></div>;
}
