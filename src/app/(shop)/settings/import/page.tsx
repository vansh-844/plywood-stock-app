import type { Metadata } from "next";
import { read } from "@/server/auth";
import { Head } from "@/ui/bits";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "Upload a sheet" };

export default async function Page() {
  await read(async () => null, { owner: true });
  return <div className="mx-auto w-full max-w-2xl space-y-4"><Head title="Upload a sheet" back="/settings" /><ImportForm /></div>;
}
