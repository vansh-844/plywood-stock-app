import type { Metadata } from "next";
import Link from "next/link";
import { showDay, showTime, today } from "@/lib/dates";
import { count } from "@/lib/labels";
import { shops } from "@/server/admin";
import { readAsAdmin } from "@/server/auth";
import { lastBackup } from "@/server/queries";
import { Empty, Head, Note, Words } from "@/ui/bits";
import { Avatar, Icon } from "@/ui/icons";
import { OpenShop } from "./open-shop";

export const metadata: Metadata = { title: "All shops" };

export default async function Page() {
  const { rows, backup } = await readAsAdmin(async (ctx) => ({ rows: await shops(ctx), backup: await lastBackup(ctx) }));
  return (
    <>
      <Head title="All shops" sub={count(rows.length, "shop")}><Link className="btn btn-main" href="/admin/shops/new"><Icon name="plus" size={19} />New shop</Link></Head>
      {rows.length ? <div className="list">{rows.map((s) => (
        <div key={s.id} className="row flex-wrap">
          <Avatar name={s.name} size={46} />
          <Words className="min-w-[220px]" name={s.name} sub={`${s.owners ? `Owner: ${s.owners}` : "No owner can sign in"}. ${s.lastBill ? `Last bill: ${showDay(s.lastBill, today())}` : "No bills yet"}`} tags={!s.active && <span className="tag tag-warn">Switched off</span>} />
          <span className="flex gap-2 max-md:w-full max-md:[&>.btn]:flex-1">
            <Link className="btn" href={`/admin/shops/${s.id}`} aria-label={`Manage ${s.name}`}>Manage</Link>
            <OpenShop id={s.id} name={s.name} />
          </span>
        </div>
      ))}</div> : <Empty icon="shop">No shops yet. Press New shop to create the first one.</Empty>}
      {backup && !backup.late ? <p className="hint">Last backup: {showTime(backup.at)}</p> : <Note>{backup ? `Last backup: ${showTime(backup.at)}` : "No backup has been made yet"}</Note>}
    </>
  );
}
