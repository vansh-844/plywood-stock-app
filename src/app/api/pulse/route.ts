import { NextResponse } from "next/server";
import { currentUser, read } from "@/server/auth";
import { pulse } from "@/server/queries";

/** How many requests or answers are waiting. The menu asks every 20 seconds while the page is open. */
export async function GET() {
  const who = await currentUser();
  if (!who) return NextResponse.json({ n: 0 });
  return NextResponse.json({ n: await read(pulse), shop: who.businessId });
}
