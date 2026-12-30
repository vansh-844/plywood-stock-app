import "server-only";
import { z } from "zod";
import type { Gst } from "@/lib/bill-math";
import { isDay } from "@/lib/dates";
import { gstinProblem, STATES } from "@/lib/gst";
import { METHODS } from "@/lib/labels";
import { MAX_PAISE } from "@/lib/money";

/** Shared pieces of input checks. Amounts are paise, dates are YYYY-MM-DD. */
export const id = z.uuid();
export const paise = z.number().int().min(0).max(MAX_PAISE);
export const amount = z.number().int("Enter the amount").positive("Enter the amount").max(MAX_PAISE, "That amount is too large");
/** Not zero. Below 0 lowers a balance */
export const change = z.number().int("Enter the amount").min(-MAX_PAISE, "That amount is too large").max(MAX_PAISE, "That amount is too large").refine((n) => n !== 0, "Enter the amount");
export const signed = z.number().int().min(-MAX_PAISE).max(MAX_PAISE);
const threeDecimals = (n: number) => Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-6;
export const qty = z.number().positive("Enter how many").max(1_000_000, "That count is too large").refine(threeDecimals, "Use at most 3 decimals");
export const count = z.number().min(0, "The count cannot be below 0").max(1_000_000, "That count is too large").refine(threeDecimals, "Use at most 3 decimals");
export const dim = z.number().positive().max(9999).refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "Use at most 2 decimals in a size");
export const days = z.number().int("Enter whole days").min(0, "Enter 0 days or more").max(365, "Use at most 365 days");
export const day = z.string().refine(isDay, "Enter the date");
export const text = (max = 200) => z.string().trim().max(max, `Use at most ${max} letters`);
export const name = text(120).min(1, "Enter the name");
export const reason = text(200).min(3, "Say why, in a few words");
export const method = z.enum(METHODS);
export const pin = z.string().regex(/^\d{4,6}$/, "A PIN is 4 to 6 digits");
export const password = z.string().min(8, "Use at least 8 letters or digits").max(200);
/** This one opens every shop, so it is longer */
export const adminPassword = z.string().min(12, "Use at least 12 letters or digits").max(200);
export const phone = z.string().transform((s) => s.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, ""))
  .refine((s) => s === "" || s.length === 10, "A phone number has 10 digits");
export const gstin = z.string().transform((s) => s.toUpperCase().replace(/\s/g, "") || null).nullable()
  .superRefine((s, c) => {
    const p = s && gstinProblem(s);
    if (p) c.addIssue({ code: "custom", message: p });
  });
/** `value` is a rate in hundredths of a percent for "percent", paise for "amount", and unused otherwise */
export const gst = <const M extends readonly Gst["mode"][]>(modes: M) =>
  z.object({ mode: z.enum(modes), value: paise.default(0) }).refine((g) => g.mode !== "percent" || g.value <= 4000, "GST is at most 40%");
export const vehicle = z.string().transform((s) => s.toUpperCase().replace(/[^A-Z0-9]/g, "")).refine((s) => s === "" || /^[A-Z0-9]{4,12}$/.test(s), "Check the vehicle number, like DL 1LX 4521");
/** All of it can be filled in or changed after the bill is saved */
export const delivery = z.object({ date: day.nullable().default(null), at: text(200).default(""), driverId: id.nullable().default(null), vehicle: vehicle.default("") });
export const state = z.string().refine((s) => s in STATES, "Choose the state");
