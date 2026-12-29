import { NextResponse, type NextRequest } from "next/server";
import { elsewhere, publicHost, sideOf } from "@/lib/hosts";

/** Shows each address its own pages. See src/lib/hosts.ts. Saves are checked in api/do. */
export function proxy(req: NextRequest) {
  const { SHOP_HOST, ADMIN_HOST } = process.env, names = { SHOP_HOST, ADMIN_HOST };
  const host = publicHost(req.headers), path = req.nextUrl.pathname;
  const to = elsewhere(sideOf(host, names), path, names);
  if (!to) return NextResponse.next();
  if (to === "missing") return NextResponse.rewrite(new URL("/not-here", req.url));
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0] ?? "https";
  // Not a permanent redirect: browsers would remember it even after the names are taken away
  return NextResponse.redirect(new URL(to.path + req.nextUrl.search, `${proto}://${to.host ?? host}`), 307);
}

export const config = { matcher: ["/((?!api/|_next/|icon.svg).*)"] };
