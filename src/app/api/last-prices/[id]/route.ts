import { NextResponse, type NextRequest } from "next/server";
import { currentUser, read } from "@/server/auth";
import { lastPrices } from "@/server/queries";

/** What one party paid last for each item. New bill asks when a party is chosen. */
export async function GET(_: NextRequest, { params }: RouteContext<"/api/last-prices/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id) || !(await currentUser())) return NextResponse.json({});
  return NextResponse.json(await read((ctx) => lastPrices(ctx, id)), { headers: { "cache-control": "no-store" } });
}
