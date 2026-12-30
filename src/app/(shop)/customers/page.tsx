import type { Metadata } from "next";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { customers, dues, suppliers } from "@/server/queries";
import { PartiesHead } from "../heads";
import { CustomerList } from "./customer-list";
import { SHOWS } from "./shows";

export const metadata: Metadata = { title: "Parties" };

/** Also opened with ?show=due from Today. */
export default async function Page({ searchParams }: PageProps<"/customers">) {
  const p = await searchParams, show = SHOWS.find((s) => s === p.show) ?? "owes";
  const { all, owing, sellers, today, owner } = await read(async (ctx) => ({ all: await customers(ctx), owing: await dues(ctx), sellers: await suppliers(ctx), today: ctx.today, owner: isOwner(ctx) }));
  return (
    <>
      <PartiesHead />
      <CustomerList key={show} start={show} all={all} owing={owing} suppliers={sellers} today={today} owner={owner} />
    </>
  );
}
