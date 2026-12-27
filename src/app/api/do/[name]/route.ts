import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { actions } from "@/server/actions";
import { currentUser, signInOwner, signInPin, signOut, redeemDeviceCode } from "@/server/auth";
import { UserError } from "@/server/db";
import * as f from "@/server/inputs";
import { runAction } from "@/server/run";

/** Sign-in steps work before there is a user, so they are not ordinary actions. */
const open: Record<string, (raw: unknown) => Promise<unknown>> = {
  signInOwner: (raw) => {
    const i = z.object({ phone: f.phone, password: z.string().max(200), label: f.text(60) }).parse(raw);
    return signInOwner(i.phone, i.password, i.label || "Owner's device");
  },
  signInPin: (raw) => {
    const i = z.object({ userId: f.id, pin: f.pin }).parse(raw);
    return signInPin(i.userId, i.pin);
  },
  addThisDevice: (raw) => redeemDeviceCode(z.object({ code: z.string().max(40) }).parse(raw).code),
  signOut: () => signOut(),
};

/** Only our own pages may call this. Together with SameSite cookies this stops other sites acting as the user. */
function fromOurPage(req: NextRequest): boolean {
  const site = req.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = req.headers.get("origin");
  return !!origin && new URL(origin).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host"));
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const fail = (status: number, error: string, more: object = {}) => NextResponse.json({ error, ...more }, { status });
  if (!fromOurPage(req) || !req.headers.get("content-type")?.startsWith("application/json")) return fail(403, "Not allowed");
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return fail(400, "Not allowed");
  }
  try {
    if (Object.hasOwn(open, name)) return NextResponse.json({ data: (await open[name](raw)) ?? null });
    if (!Object.hasOwn(actions, name)) return fail(404, "Not found");
    const who = await currentUser();
    if (!who) return fail(401, "Sign in again. Nothing was saved", { code: "signin" });
    const a = actions[name as keyof typeof actions] as Parameters<typeof runAction>[0];
    return NextResponse.json({ data: (await runAction(a, who, raw)) ?? null });
  } catch (e) {
    if (e instanceof UserError) return fail(400, e.message, { code: e.code, lines: e.lines });
    if (e instanceof z.ZodError) return fail(400, e.issues[0].message.startsWith("Invalid") ? "Check what you typed" : e.issues[0].message);
    console.error(JSON.stringify({ severity: "ERROR", action: name, message: String(e), stack: (e as Error).stack }));
    return fail(500, "Something went wrong. Nothing was saved, so you can try again");
  }
}
