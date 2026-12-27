import type { Metadata } from "next";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { catalogue, suppliers } from "@/server/queries";
import { GoodsInForm } from "./goods-in-form";

export const metadata: Metadata = { title: "Goods came in" };

export default async function Page() {
  return <GoodsInForm {...await read(async (ctx) => ({ items: await catalogue(ctx), suppliers: await suppliers(ctx), owner: isOwner(ctx), today: ctx.today }))} />;
}
