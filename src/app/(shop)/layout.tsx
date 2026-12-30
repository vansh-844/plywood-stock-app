import { read } from "@/server/auth";
import { isOwner, mayPayOut } from "@/server/context";
import { pulse, shop } from "@/server/queries";
import { Nav } from "@/ui/nav";

export default async function ShopLayout({ children }: LayoutProps<"/">) {
  const nav = await read(async (ctx) => ({ shopId: ctx.businessId, admin: ctx.user.role === "admin", shop: (await shop(ctx)).name, user: ctx.user.name, owner: isOwner(ctx), payOut: mayPayOut(ctx), waiting: await pulse(ctx) }));
  return (
    <div className="md:flex md:items-start">
      <Nav {...nav} />
      <main key={nav.shopId} className="flex min-h-[calc(100dvh-var(--menu))] flex-col gap-4 px-[var(--side)] pt-4 pb-5 max-md:mb-[var(--menu)] md:min-h-dvh md:min-w-0 md:flex-1 md:gap-5 md:px-9 md:pt-[26px] md:pb-12 md:has-[.split]:p-0">
        {/* The width of a page. New bill takes all of it, for the bar at its bottom */}
        <div className="page max-w-[1120px] md:mx-0 md:has-[.split]:max-w-none">{children}</div>
      </main>
    </div>
  );
}
