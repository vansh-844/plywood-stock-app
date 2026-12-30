import { NextResponse, type NextRequest } from "next/server";
import { currentUser, read } from "@/server/auth";
import { stockPart } from "@/server/queries";

/** The next part of the Stock page, or what was searched for. It asks while someone scrolls or types. */
export async function GET(req: NextRequest) {
  const who = await currentUser(), headers = { "cache-control": "no-store" }, p = req.nextUrl.searchParams;
  if (!who) return NextResponse.json({ code: "signin" }, { status: 401, headers });
  // The super admin opened another shop in another tab. Its items must not show in this one
  if (req.headers.get("x-shop") !== who.businessId) return NextResponse.json({ code: "shop" }, { status: 409, headers });
  const from = Math.min(1_000_000, Math.max(0, Math.trunc(Number(p.get("from"))) || 0));
  return NextResponse.json(await read((ctx) => stockPart(ctx, { q: (p.get("q") ?? "").slice(0, 100), low: p.get("low") === "1", kind: p.get("kind") ?? "", from })), { headers });
}
