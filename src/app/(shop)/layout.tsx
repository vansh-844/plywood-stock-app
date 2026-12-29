import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { pulse, shop } from "@/server/queries";
import { Nav } from "@/ui/nav";

export default async function ShopLayout({ children }: LayoutProps<"/">) {
  const nav = await read(async (ctx) => ({ shopId: ctx.businessId, admin: ctx.user.role === "admin", shop: (await shop(ctx)).name, user: ctx.user.name, owner: isOwner(ctx), waiting: await pulse(ctx) }));
  return (
    <>
      <Nav {...nav} />
      <main key={nav.shopId} className="mx-auto flex min-h-[calc(100dvh-56px-64px-env(safe-area-inset-bottom))] max-w-6xl flex-col gap-4 px-4 pt-3 max-md:mb-[calc(64px+env(safe-area-inset-bottom))] md:pt-5 md:pb-12">{children}</main>
    </>
  );
}
