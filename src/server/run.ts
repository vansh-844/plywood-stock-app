import "server-only";
import type { z } from "zod";
import { makeCtx, type Action, type User } from "./context";
import { inBusiness, UserError } from "./db";

/** The one way an action runs: check the role, check the input, then do everything in one transaction. */
export async function runAction<I extends z.ZodType, O>(
  a: Action<I, O>, who: { businessId: string; user: User; deviceId?: string | null }, raw: unknown,
): Promise<O> {
  if (a.owner && who.user.role !== "owner") throw new UserError("Only the owner can do this");
  const parsed = a.input.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const at = issue.path.findIndex((p) => p === "lines" || p === "items");
    const line = at >= 0 ? issue.path[at + 1] : undefined;
    // Our own messages are written for people. Zod's are not.
    const text = /^(Invalid|Too|Unrecognized|Expected)/.test(issue.message) ? `Check the ${String(issue.path.at(-1) ?? "form")}` : issue.message;
    throw new UserError(text, typeof line === "number" ? { lines: { [line]: text } } : {});
  }
  return inBusiness(who.businessId, (tx) => a.run(makeCtx(tx, who.businessId, who.user, who.deviceId), parsed.data));
}
