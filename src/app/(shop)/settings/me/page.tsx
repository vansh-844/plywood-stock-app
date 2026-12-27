import type { Metadata } from "next";
import { read } from "@/server/auth";
import { Head } from "@/ui/bits";
import { MyForm } from "./my-form";

export const metadata: Metadata = { title: "My PIN and password" };

export default async function Page() {
  await read(async () => null, { owner: true });
  return <div className="mx-auto w-full max-w-md space-y-4"><Head title="My PIN and password" back="/settings" /><MyForm /></div>;
}
