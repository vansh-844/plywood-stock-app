import type { Metadata } from "next";
import Link from "next/link";
import { read } from "@/server/auth";
import { customers, dues } from "@/server/queries";
import { Head } from "@/ui/bits";
import { CustomerList } from "./customer-list";

export const metadata: Metadata = { title: "Customers" };

export default async function Page() {
  const { all, owing, today } = await read(async (ctx) => ({ all: await customers(ctx), owing: await dues(ctx), today: ctx.today }));
  return (
    <>
      <Head title="Customers"><Link className="btn" href="/customers/new">New customer</Link></Head>
      <CustomerList all={all} owing={owing} today={today} />
    </>
  );
}
