import type { Metadata } from "next";
import Link from "next/link";
import { showTime } from "@/lib/dates";
import { pct } from "@/lib/labels";
import { inr } from "@/lib/money";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { lastBackup } from "@/server/queries";
import { Head, Words } from "@/ui/bits";
import { Icon, Pic } from "@/ui/icons";
import { SignOut } from "./sign-out";

export const metadata: Metadata = { title: "Settings" };
const PLACES = [
  ["/settings/shop", "shop", "Shop details", "Name, address and GST number printed on bills"], ["/settings/people", "customers", "People and phones", "Workers, PINs, limits, and which phones can be used"],
  ["/settings/import", "up2", "Upload items or parties", "First-day stock and dues from an Excel sheet"], ["/settings/me", "lock", "My PIN and password", ""],
] as const;

export default async function Page() {
  const { user, owner, backup } = await read(async (ctx) => ({ user: ctx.user, owner: isOwner(ctx), backup: isOwner(ctx) ? await lastBackup(ctx) : null }));
  const admin = user.role === "admin", places = admin ? PLACES.filter(([href]) => href !== "/settings/me") : PLACES;
  return (
    <div className="page max-w-[640px]">
      <Head title={user.name} sub={admin ? "You can do everything the owner can. The history shows it was you" : owner ? "Owner" : "Worker"} />
      {owner ? <div className="list">{places.map(([href, icon, name, about]) => <Link key={href} href={href} className="row"><Pic name={icon} /><Words name={name} sub={about} /><Icon name="next" size={18} weight={2.2} className="text-muted" /></Link>)}</div>
        : <div className="panel"><p className="text-[17px] font-medium">You can sell down to {pct(user.max_discount_bp)} below the normal price{user.max_credit_per_bill !== null && ` and ${inr(user.max_credit_per_bill)} credit on one bill`}. Beyond that, the owner says yes first.</p><p className="hint mt-2">Forgot your PIN? The owner can set a new one.</p></div>}
      {owner && <p className="hint">{backup ? `Last backup: ${showTime(backup.at)}` : "No backup has been made yet"}</p>}
      <SignOut to={admin ? "/admin/sign-in" : "/sign-in"} />
    </div>
  );
}
