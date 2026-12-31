"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Avatar, Icon, Mark, type IconName } from "./icons";

type Place = { href: string; label: string; icon: IconName; owns: string[]; owner?: true; more?: { href: string; label: string; owner?: true }[] };
/** `more` are the other pages of a place. A laptop shows them under the open place. */
const PLACES: Place[] = [
  { href: "/sales", label: "Sales", icon: "bill", owns: ["/bills", "/returns"], more: [{ href: "/bills/new", label: "New bill" }, { href: "/returns", label: "Sale returns" }] },
  { href: "/purchases", label: "Purchase", icon: "truck", owns: ["/purchase-returns"], more: [{ href: "/purchases/new", label: "New purchase" }, { href: "/purchase-returns", label: "Purchase returns", owner: true }] },
  { href: "/customers", label: "Parties", icon: "customers", owns: ["/suppliers"] },
  { href: "/payments", label: "Payments", icon: "payments", owns: [] },
  { href: "/stock", label: "Stock", icon: "stock", owns: [] },
  { href: "/reports", label: "Reports", icon: "today", owns: ["/today", "/changes", "/gst", "/ok"], owner: true, more: [{ href: "/today", label: "Today" }, { href: "/gst", label: "GST file" }, { href: "/changes", label: "Who changed what" }] },
];

/** Bottom menu on a phone, side menu on a laptop. The number shows requests for the owner or answers for a worker. */
export function Nav({ shopId, shop, user, owner, payOut, admin, waiting }: { shopId: string; shop: string; user: string; owner: boolean; payOut: boolean; admin: boolean; waiting: number }) {
  const path = usePathname(), router = useRouter();
  const [asked, setAsked] = useState<{ base: number; n: number } | null>(null);
  const n = asked?.base === waiting ? asked.n : waiting;
  const last = useRef(waiting);
  useEffect(() => {
    const ask = async () => {
      if (document.hidden) return;
      try {
        const r: { n: number; shop?: string } = await (await fetch("/api/pulse")).json();
        // The super admin opened another shop in another tab. Start this tab again, so the two are never mixed
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        if (r.shop && r.shop !== shopId) return location.assign("/");
        if (r.n !== last.current) {
          last.current = r.n;
          setAsked({ base: waiting, n: r.n });
          router.refresh();
        }
      } catch {}
    };
    const t = setInterval(ask, 20_000);
    document.addEventListener("visibilitychange", ask);
    return () => (clearInterval(t), document.removeEventListener("visibilitychange", ask));
  }, [router, waiting, shopId]);

  const under = (h: string) => path === h || path.startsWith(h + "/");
  const who = admin ? "Super admin" : user;
  return (
    <header data-shop={shopId} data-owner={owner || undefined} data-pay-out={payOut || undefined} className="relative z-20 md:sticky md:top-0 md:flex md:h-dvh md:w-[228px] md:shrink-0 md:flex-col md:gap-1 md:overflow-y-auto md:bg-pine md:px-3 md:py-4 md:text-white">
      {admin && <Link href="/admin" className="flex min-h-11 items-center gap-2 bg-pine px-[18px] text-[15px] font-semibold text-white md:mb-1.5 md:rounded-xl md:bg-white md:px-3 md:font-bold md:text-ink"><Icon name="back" size={19} weight={2.2} />All shops</Link>}
      <div className="who absolute top-full left-[18px] mt-4 max-w-[calc(100vw-100px)] md:static md:mt-0 md:flex md:max-w-none md:items-center md:gap-3 md:px-2 md:pt-1 md:pb-4">
        <span className="max-md:hidden"><Mark /></span>
        <span className="block min-w-0 truncate text-[14px] leading-5 font-semibold text-muted md:line-clamp-3 md:text-[16.5px] md:font-bold md:whitespace-normal md:text-white">{shop}</span>
      </div>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 flex h-[var(--menu)] border-t border-line bg-white px-1 pt-1.5 pb-[env(safe-area-inset-bottom)] md:static md:h-auto md:flex-col md:gap-[3px] md:border-0 md:bg-transparent md:p-0">
        {PLACES.filter((p) => !p.owner || owner).map((p) => {
          const on = [p.href, ...p.owns].some(under), count = n > 0 && p.label === (owner ? "Reports" : "Sales"), sub = on ? p.more?.find((m) => under(m.href)) : undefined;
          return (
            <div key={p.href} className="min-w-0 max-md:flex-1">
              <Link href={p.href} aria-current={on && !sub ? "page" : on ? "true" : undefined}
                className={`relative flex flex-col items-center gap-[3px] pt-1 text-[13px] leading-[18px] max-md:tracking-[-0.02em] md:min-h-[46px] md:flex-row md:gap-3 md:rounded-xl md:px-3 md:py-0 md:text-[16.5px] md:hover:text-white ${on ? "font-bold text-ink md:text-white" : "font-semibold text-muted md:font-medium md:text-pine-ink"} ${on && !sub ? "md:bg-white/14" : ""}`}>
                <span className={`flex h-8 w-full max-w-14 items-center justify-center rounded-2xl md:h-auto md:w-auto ${on ? "bg-ink text-white md:bg-transparent" : ""}`}><Icon name={p.icon} size={22} weight={on ? 2.2 : 1.9} /></span>
                <span className="md:flex-1">{p.label}</span>
                {count && <span className="absolute top-0.5 left-1/2 ml-2.5 h-5 min-w-5 rounded-full bg-badge px-1.5 text-center text-[13px] leading-5 font-bold text-ink md:static md:ml-0">{n}<span className="sr-only"> waiting</span></span>}
              </Link>
              {on && p.more?.filter((m) => !m.owner || owner).map((m) => (
                <Link key={m.href} href={m.href} aria-current={sub === m ? "page" : undefined} className={`ml-[33px] flex min-h-11 items-center rounded-xl px-3 text-[15.5px] hover:text-white max-md:hidden ${sub === m ? "bg-white/14 font-bold text-white" : "font-medium text-pine-ink"}`}>{m.label}</Link>
              ))}
            </div>
          );
        })}
      </nav>
      <Link href="/settings" aria-current={under("/settings") ? "page" : undefined}
        className={`who absolute top-full right-[18px] mt-[22px] rounded-[14px] md:static md:mt-auto md:flex md:items-center md:gap-3 md:px-2.5 md:py-2 md:hover:bg-white/14 ${under("/settings") ? "md:bg-white/14" : ""}`}>
        <Avatar name={who} size={42} className="bg-pine-tile text-pine" />
        <span className="min-w-0 max-md:sr-only"><span className="block truncate text-[15.5px] font-bold">{who}</span> <span className="block text-[14px] text-pine-ink">{admin ? "All shops" : owner ? "Owner" : "Worker"}</span></span>
      </Link>
    </header>
  );
}
