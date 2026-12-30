"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { STATES } from "@/lib/gst";
import { parseRupees, toInput } from "@/lib/money";
import type { Shop } from "@/server/queries";
import { Field, Note, Problem } from "@/ui/bits";
import { call, useCall } from "@/ui/call";
import { Num, Rupees } from "@/ui/fields";

export function ShopForm({ shop }: { shop: Shop }) {
  const router = useRouter();
  const [v, setV] = useState({ ...shop, gstin: shop.gstin ?? "", limit: toInput(shop.defaultCreditLimit) || "0", days: String(shop.defaultPaymentDays) }), [saved, setSaved] = useState(false);
  const { busy, error, run } = useCall();
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => (setV({ ...v, [k]: e.target.value }), setSaved(false));
  const limit = parseRupees(v.limit || "0");
  const days = /^\d{1,3}$/.test(v.days.trim()) && Number(v.days) <= 365 ? Number(v.days) : null;
  return (
    <form className="page" onSubmit={(e) => (e.preventDefault(), run(async () => {
      await call("saveShop", { name: v.name, address: v.address, phone: v.phone, gstin: v.gstin, stateCode: v.stateCode, billPrefix: v.billPrefix, billFooter: v.billFooter, defaultCreditLimit: limit!, defaultPaymentDays: days!, approvalPhone: v.approvalPhone });
      setSaved(true);
      router.refresh();
    }))}>
      <Field label="Shop name"><input className="field" required maxLength={120} value={v.name} onChange={set("name")} /></Field>
      <Field label="Address"><textarea className="field" rows={2} maxLength={300} value={v.address} onChange={set("address")} /></Field>
      <Field label="Phone number"><input className="field" type="tel" maxLength={16} value={v.phone} onChange={set("phone")} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="GST number"><input className="field uppercase" maxLength={20} value={v.gstin} onChange={set("gstin")} /></Field>
        <Field label="State"><select className="field" value={v.stateCode} onChange={set("stateCode")}>{Object.entries(STATES).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></Field>
        <Field label="Usual credit limit" hint="For new parties. You can change it for each"><Rupees value={v.limit} bad={limit === null} onChange={set("limit")} /></Field>
        <Field label="Usual payment days" hint="For new parties. You can change it for each. It shows who is due, and never stops a bill" error={days === null ? "Enter whole days, 0 to 365" : ""}><Num inputMode="numeric" value={v.days} bad={days === null} onChange={set("days")} /></Field>
        <Field label="Phone for override requests" hint="Workers send you a WhatsApp message with a link here. Empty: they choose the chat"><input className="field" type="tel" maxLength={16} value={v.approvalPhone} onChange={set("approvalPhone")} /></Field>
        <Field label="Letters before the bill number" hint="Up to 2. Empty gives 26-27/1"><input className="field uppercase" maxLength={2} value={v.billPrefix} onChange={set("billPrefix")} /></Field>
      </div>
      <Field label="Line at the end of every bill" hint="Like your return rule or bank details"><textarea className="field" rows={3} maxLength={500} value={v.billFooter} onChange={set("billFooter")} /></Field>
      <Problem error={error} />
      {saved && <Note kind="good" role="status">Saved. New bills use this.</Note>}
      <div className="bar"><button className="btn btn-main" disabled={busy || limit === null || days === null}>{busy ? "Saving" : "Save"}</button></div>
    </form>
  );
}
