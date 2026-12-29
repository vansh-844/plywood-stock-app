import type { Metadata } from "next";
import Link from "next/link";
import { showTime } from "@/lib/dates";
import { pct } from "@/lib/labels";
import { inr } from "@/lib/money";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { lastBackup } from "@/server/queries";
import { Head } from "@/ui/bits";
import { SignOut } from "./sign-out";

export const metadata: Metadata = { title: "Settings" };
const PLACES = [
  ["/settings/shop", "Shop details", "Name, address and GST number printed on bills"], ["/settings/people", "People and phones", "Workers, PINs, limits, and which phones can be used"],
  ["/settings/import", "Upload items or customers", "First-day stock and dues from an Excel sheet"], ["/settings/me", "My PIN and password", ""],
];

export default async function Page() {
  const { user, owner, backup } = await read(async (ctx) => ({ user: ctx.user, owner: isOwner(ctx), backup: isOwner(ctx) ? await lastBackup(ctx) : null }));
  const admin = user.role === "admin", places = admin ? PLACES.filter(([href]) => href !== "/settings/me") : PLACES;
  return (
    <div className="mx-auto w-full max-w-xl space-y-4">
      <Head title={user.name} sub={admin ? "You can do everything the owner can. The history shows it was you" : owner ? "Owner" : "Worker"} />
      {owner ? <div className="list">{places.map(([href, name, about]) => <Link key={href} href={href} className="row"><span className="flex-1"><span className="block font-medium">{name}</span><span className="hint block">{about}</span></span><span aria-hidden className="text-muted">→</span></Link>)}</div>
        : <div className="card"><p>You can give up to {pct(user.max_discount_bp)} discount{user.max_credit_per_bill !== null && ` and ${inr(user.max_credit_per_bill)} credit on one bill`}. Above that, the owner says yes first.</p><p className="hint mt-2">Forgot your PIN? The owner can set a new one.</p></div>}
      {owner && <p className="hint">{backup ? `Last backup: ${showTime(backup.at)}` : "No backup has been made yet"}</p>}
      <SignOut to={admin ? "/admin/sign-in" : "/sign-in"} />
    </div>
  );
}
