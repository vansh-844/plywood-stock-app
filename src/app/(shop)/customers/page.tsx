import type { Metadata } from "next";
import Link from "next/link";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { customers, dues, suppliers } from "@/server/queries";
import { Head } from "@/ui/bits";
import { Icon } from "@/ui/icons";
import { CustomerList } from "./customer-list";
import { SHOWS } from "./shows";

export const metadata: Metadata = { title: "Parties" };

/** Also opened with ?show=due from Today. */
export default async function Page({ searchParams }: PageProps<"/customers">) {
  const p = await searchParams, show = SHOWS.find((s) => s === p.show) ?? "owes";
  const { all, owing, sellers, today, owner } = await read(async (ctx) => ({ all: await customers(ctx), owing: await dues(ctx), sellers: await suppliers(ctx), today: ctx.today, owner: isOwner(ctx) }));
  return (
    <>
      <Head title="Parties"><Link className="btn btn-main max-md:bg-soft2 max-md:text-ink" href="/customers/new"><Icon name="plus" size={19} />New party</Link></Head>
      <CustomerList key={show} start={show} all={all} owing={owing} suppliers={sellers} today={today} owner={owner} />
    </>
  );
}
