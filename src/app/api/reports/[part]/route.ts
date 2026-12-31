import { NextResponse, type NextRequest } from "next/server";
import { today } from "@/lib/dates";
import { readRange, readStep } from "@/lib/report";
import { currentUser, read } from "@/server/auth";
import { isOwner, type Ctx } from "@/server/context";
import { money, owes, stockToActOn, topItems, topParties } from "@/server/reports";

/** The reports under the first one. The page asks for each when it is scrolled to. */
export async function GET(req: NextRequest, { params }: RouteContext<"/api/reports/[part]">) {
  const { part } = await params, p = req.nextUrl.searchParams, headers = { "cache-control": "no-store" };
  const who = await currentUser();
  if (!who) return NextResponse.json({ code: "signin" }, { status: 401, headers });
  // The super admin opened another shop in another tab. Its figures must not show in this one
  if (req.headers.get("x-shop") !== who.businessId) return NextResponse.json({ code: "shop" }, { status: 409, headers });
  if (!isOwner(who)) return NextResponse.json({ code: "owner" }, { status: 403, headers });
  const range = readRange(p.get("from"), p.get("to"), today()), by = readStep(p.get("by"), range), type = p.get("type");
  const ask = { ...range, type: type === "retail" || type === "wholesale" ? type : null, items: [] } as const, sort = (p.get("sort") ?? "amount").slice(0, 40);
  const parts: Record<string, (ctx: Ctx) => Promise<unknown>> = {
    items: (ctx) => topItems(ctx, { ...ask, items: [] }, sort),
    parties: (ctx) => topParties(ctx, { ...ask, items: [] }, p.get("less") === "1"),
    money: (ctx) => money(ctx, range, by),
    owes, stock: stockToActOn,
  };
  if (!Object.hasOwn(parts, part)) return NextResponse.json({ code: "missing" }, { status: 404, headers });
  return NextResponse.json(await read(parts[part]), { headers });
}
