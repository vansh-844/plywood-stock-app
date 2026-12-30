"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { inr } from "@/lib/money";
import { Note } from "@/ui/bits";
import { call } from "@/ui/call";
import { ReasonDialog } from "@/ui/people";

export function CancelBill({ bill, askPin }: { bill: { id: string; number: string; total: number; paid: number; credit: number; name: string | null }; askPin: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false), [money, setMoney] = useState<"undo" | "keep">("undo");
  return (
    <>
      <button type="button" className="btn btn-big btn-bad" onClick={() => setOpen(true)}>Cancel this bill</button>
      {open && (
        <ReasonDialog title={`Cancel bill ${bill.number}?`} button="Cancel the bill" reasons={["Wrong item", "Wrong price", "Wrong customer", "Customer changed their mind"]} askPin={askPin} onClose={() => setOpen(false)}
          note={<>
            <p>The items go back in stock{bill.credit > 0 && bill.name ? ` and ${bill.name} no longer owes ${inr(bill.credit)} for it` : ""}. The bill stays on the list, marked as cancelled.</p>
            {bill.paid > 0 && (bill.name ? (
              <fieldset><legend className="label">What happens to the {inr(bill.paid)} they paid?</legend>
                <div className="grid gap-2">
                  <button type="button" className="opt" aria-pressed={money === "undo"} onClick={() => setMoney("undo")}>Given back, or was never paid</button>
                  <button type="button" className="opt" aria-pressed={money === "keep"} onClick={() => setMoney("keep")}>Keep it on their account</button>
                </div>
              </fieldset>
            ) : <Note>Give back {inr(bill.paid)}.</Note>)}
          </>}
          onSave={async (reason, ownerPin) => {
            await call("cancelBill", { id: bill.id, reason, money, ownerPin });
            setOpen(false);
            router.refresh();
          }} />
      )}
    </>
  );
}
