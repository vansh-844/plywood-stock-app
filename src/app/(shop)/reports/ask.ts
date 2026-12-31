import type { Range, Step } from "@/lib/report";
import type { SaleType } from "@/server/queries";

/** The most items to choose at once. Here because the server needs the number too, and gets none from a "use client" file */
export const MOST = 20;
/** What the page was asked for. It is all in the address, so the back button works and a reload keeps it. */
export type Shown = Range & { /** the dates were chosen, not the usual one year */ chosen: boolean; type: SaleType | null; by: Step; /** by was chosen */ step: string; items: string[] };
export function link(s: Shown, more: Partial<Record<"from" | "to" | "type" | "by" | "items", string>> = {}): string {
  const now = { from: s.chosen ? s.from : "", to: s.chosen ? s.to : "", type: s.type ?? "", by: s.step, items: s.items.join(","), ...more };
  const q = new URLSearchParams(Object.entries(now).filter(([, v]) => v)).toString().replaceAll("%2C", ",");
  return q ? `/reports?${q}` : "/reports";
}
