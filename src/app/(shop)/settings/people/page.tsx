import type { Metadata } from "next";
import { read } from "@/server/auth";
import { devices, workers } from "@/server/queries";
import { Head } from "@/ui/bits";
import { People } from "./people-forms";

export const metadata: Metadata = { title: "People and phones" };

export default async function Page() {
  const d = await read(async (ctx) => ({ workers: await workers(ctx), devices: await devices(ctx), here: ctx.deviceId }), { owner: true });
  return <div className="mx-auto w-full max-w-2xl space-y-4"><Head title="People and phones" back="/settings" /><People {...d} /></div>;
}
