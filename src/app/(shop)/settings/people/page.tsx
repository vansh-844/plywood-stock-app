import type { Metadata } from "next";
import { read } from "@/server/auth";
import { devices, workers } from "@/server/queries";
import { staff } from "@/server/summary";
import { Head } from "@/ui/bits";
import { People } from "./people-forms";

export const metadata: Metadata = { title: "People and phones" };

export default async function Page() {
  const d = await read(async (ctx) => ({ workers: await workers(ctx), staff: await staff(ctx), devices: await devices(ctx), here: ctx.deviceId }), { owner: true });
  return <div className="page max-w-[760px]"><Head title="People and phones" back="/settings" /><People {...d} /></div>;
}
