import type { Metadata } from "next";
import { read } from "@/server/auth";
import { Head } from "@/ui/bits";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "Upload a sheet" };

export default async function Page() {
  await read(async () => null, { owner: true });
  return <div className="page max-w-[760px]"><Head title="Upload a sheet" back="/settings" /><ImportForm /></div>;
}
