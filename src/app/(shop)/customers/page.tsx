import type { Metadata } from "next";
import Link from "next/link";
import { read } from "@/server/auth";
import { customers, dues } from "@/server/queries";
import { Head } from "@/ui/bits";
import { Icon } from "@/ui/icons";
import { CustomerList } from "./customer-list";

export const metadata: Metadata = { title: "Customers" };

export default async function Page() {
  const { all, owing, today } = await read(async (ctx) => ({ all: await customers(ctx), owing: await dues(ctx), today: ctx.today }));
  return (
    <>
      <Head title="Customers"><Link className="btn btn-main max-md:bg-soft2 max-md:text-ink" href="/customers/new"><Icon name="plus" size={19} />New customer</Link></Head>
      <CustomerList all={all} owing={owing} today={today} />
    </>
  );
}
