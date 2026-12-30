"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "@/ui/call";
import { ReasonDialog } from "@/ui/people";

export function CancelPayment({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="link text-[15px] text-orange" onClick={() => setOpen(true)}>Cancel</button>
      {open && <ReasonDialog title={title} button="Cancel the payment" reasons={["Cheque bounced", "Wrong person", "Wrong amount", "Entered twice"]} onClose={() => setOpen(false)}
        note={<p>The balance goes back to what it was. The payment stays on the list, marked as cancelled.</p>}
        onSave={async (reason) => (await call("cancelPayment", { id, reason }), setOpen(false), router.refresh())} />}
    </>
  );
}
