import type { Metadata } from "next";
import Link from "next/link";
import { showDay, showTime, today } from "@/lib/dates";
import { count } from "@/lib/labels";
import { shops } from "@/server/admin";
import { readAsAdmin } from "@/server/auth";
import { lastBackup } from "@/server/queries";
import { Empty, Head } from "@/ui/bits";
import { OpenShop } from "./open-shop";

export const metadata: Metadata = { title: "All shops" };

export default async function Page() {
  const { rows, backup } = await readAsAdmin(async (ctx) => ({ rows: await shops(ctx), backup: await lastBackup(ctx) }));
  return (
    <>
      <Head title="All shops" sub={count(rows.length, "shop")}><Link className="btn btn-main" href="/admin/shops/new">New shop</Link></Head>
      {rows.length ? <div className="list">{rows.map((s) => (
        <div key={s.id} className="row flex-wrap">
          <span className="min-w-40 flex-1">
            <span className="block font-medium break-words">{s.name} {!s.active && <span className="tag tag-warn">Switched off</span>}</span>
            <span className="hint block">{s.owners ? `Owner: ${s.owners}` : "No owner can sign in"}</span>
            <span className="hint block">{s.lastBill ? `Last bill: ${showDay(s.lastBill, today())}` : "No bills yet"}</span>
          </span>
          <span className="flex gap-2">
            <Link className="btn btn-small" href={`/admin/shops/${s.id}`} aria-label={`Manage ${s.name}`}>Manage</Link>
            <OpenShop id={s.id} name={s.name} />
          </span>
        </div>
      ))}</div> : <Empty>No shops yet. Press New shop to create the first one.</Empty>}
      <p className={backup && !backup.late ? "hint" : "warn"}>{backup ? `Last backup: ${showTime(backup.at)}` : "No backup has been made yet"}</p>
    </>
  );
}
