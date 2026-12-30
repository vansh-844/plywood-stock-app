import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { STATES } from "@/lib/gst";
import { owners, shops } from "@/server/admin";
import { readAsAdmin } from "@/server/auth";
import { Head, Note } from "@/ui/bits";
import { OpenShop } from "../../open-shop";
import { Owners } from "./owners";
import { Switch } from "./switch";

export const metadata: Metadata = { title: "Manage shop" };

export default async function Page({ params, searchParams }: PageProps<"/admin/shops/[id]">) {
  const { id } = await params, isNew = (await searchParams).new === "1";
  const { shop, people } = await readAsAdmin(async (ctx) => {
    const shop = (await shops(ctx)).find((s) => s.id === id);
    return { shop, people: shop ? await owners(ctx, shop.id) : [] };
  });
  if (!shop) notFound();
  const { SHOP_HOST, ADMIN_HOST } = process.env, at = SHOP_HOST && ADMIN_HOST ? ` at ${SHOP_HOST}` : "";
  return (
    <>
      <Head title={shop.name} sub={STATES[shop.stateCode]} back="/admin">{!shop.active && <span className="tag tag-warn">Switched off</span>}</Head>
      {isNew && <Note kind="good" role="status">The shop is ready. {people[0]?.name} can sign in now{at} with their phone number and password. Next, fill in the shop details for the bills.</Note>}
      <div className="grid gap-2.5 md:grid-cols-2 md:gap-3">
        <OpenShop id={shop.id} name={shop.name} look="btn btn-main min-h-[58px]">Work in this shop</OpenShop>
        <OpenShop id={shop.id} name={shop.name} look="btn btn-big min-h-[58px]" to="/settings/shop">Shop details</OpenShop>
      </div>
      <p className="hint">You can do everything the owner can. The shop&apos;s history shows that it was you.</p>
      <Owners shopId={shop.id} owners={people} />
      <Switch shopId={shop.id} name={shop.name} active={shop.active} />
    </>
  );
}
