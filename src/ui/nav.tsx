"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const ICON = {
  bill: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  customers: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14a6.5 6.5 0 0 1 3.5 6",
  payments: "M3 6h18v12H3zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M6 9v.01M18 15v.01",
  stock: "M3 7l9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4",
  today: "M4 20V10M10 20V4M16 20v-7M21 20H3",
};
const PLACES = [
  { href: "/", label: "Bill", icon: ICON.bill, owns: ["/bills"] },
  { href: "/customers", label: "Customers", icon: ICON.customers, owns: [] },
  { href: "/payments", label: "Payments", icon: ICON.payments, owns: ["/suppliers"] },
  { href: "/stock", label: "Stock", icon: ICON.stock, owns: [] },
  { href: "/today", label: "Today", icon: ICON.today, owns: ["/changes", "/gst"], owner: true },
];

/** Bottom menu on a phone, top menu on a laptop. The dot shows requests for the owner or answers for a worker. */
export function Nav({ shopId, shop, user, owner, admin, waiting }: { shopId: string; shop: string; user: string; owner: boolean; admin: boolean; waiting: number }) {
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

  const under = (h: string) => path === h || (h !== "/" && path.startsWith(h + "/"));
  return (
    <header data-shop={shopId} className="relative z-20 border-b border-line bg-white md:sticky md:top-0">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 md:h-16">
        {admin && <Link href="/admin" className="link shrink-0 no-underline">← All shops</Link>}
        <span className="min-w-0 flex-1 truncate font-semibold md:max-w-52 md:flex-none">{shop}</span>
        <nav aria-label="Main" className="fixed inset-x-0 bottom-0 flex border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:static md:h-full md:flex-1 md:border-0 md:pb-0">
          {PLACES.filter((p) => !p.owner || owner).map((p) => {
            const on = [p.href, ...p.owns].some(under), dot = n > 0 && p.label === (owner ? "Today" : "Bill");
            return (
              <Link key={p.href} href={p.href} aria-current={on ? "page" : undefined}
                className={`relative flex h-16 flex-1 flex-col items-center justify-center gap-0.5 text-[14px] font-medium md:h-full md:flex-none md:flex-row md:gap-2 md:px-4 md:text-[17px] ${on ? "text-blue md:shadow-[inset_0_-3px_0_var(--color-blue)]" : "text-muted hover:text-ink"}`}>
                <svg aria-hidden viewBox="0 0 24 24" className="size-6 md:size-5" fill="none" stroke="currentColor" strokeWidth={on ? 2.2 : 1.8} strokeLinejoin="round" strokeLinecap="round"><path d={p.icon} /></svg>
                {p.label}
                {dot && <span className="absolute top-1.5 left-1/2 ml-2 min-w-5 rounded-full bg-orange px-1.5 text-center text-[13px] font-semibold text-white md:static md:ml-0">{n}<span className="sr-only"> waiting</span></span>}
              </Link>
            );
          })}
        </nav>
        <Link href="/settings" className="link max-w-32 shrink-0 no-underline"><span className="truncate">{admin ? "Super admin" : user}</span></Link>
      </div>
    </header>
  );
}
