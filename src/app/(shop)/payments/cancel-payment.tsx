"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "@/ui/call";
import { ReasonDialog } from "@/ui/people";

type Props = { id: string; title: string };
export const CancelPayment = (p: Props) => <Cancel {...p} button="Cancel the payment" reasons={["Cheque bounced", "Wrong person", "Wrong amount", "Entered twice"]} send={(reason) => call("cancelPayment", { id: p.id, reason })}
  note="The balance goes back to what it was. The payment stays on the list, marked as cancelled." />;
/** For a payment straight to a supplier, or a changed balance */
export const CancelAdjustment = (p: Props) => <Cancel {...p} button="Cancel this entry" reasons={["Wrong person", "Wrong amount", "Entered twice"]} send={(reason) => call("cancelAdjustment", { id: p.id, reason })}
  note="The balance goes back to what it was. The entry stays on the list, marked as cancelled." />;

function Cancel({ title, button, reasons, note, send }: Props & { button: string; reasons: string[]; note: string; send: (reason: string) => Promise<unknown> }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="link text-[15px] text-orange" onClick={() => setOpen(true)}>Cancel</button>
      {open && <ReasonDialog title={title} button={button} reasons={reasons} onClose={() => setOpen(false)}
        note={<p>{note}</p>}
        onSave={async (reason) => (await send(reason), setOpen(false), router.refresh())} />}
    </>
  );
}
