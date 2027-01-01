"use client";
import { useState } from "react";
import type { OwnExpense } from "@/server/summary";
import { Note } from "@/ui/bits";
import { EntryBox } from "@/ui/entry";
import { Icon } from "@/ui/icons";

/** For everyone at the counter. The list is only what they wrote themselves. Without it the page is still opening. */
export function AddExpense({ own }: { own?: OwnExpense[] }) {
  const [open, setOpen] = useState(false), [said, setSaid] = useState("");
  return (
    <>
      <button type="button" className="btn btn-big" disabled={!own} onClick={() => (setSaid(""), setOpen(true))}><Icon name="file" size={19} />Add expense</button>
      {said && <Note kind="good" role="status" className="order-last basis-full">{said}</Note>}
      {open && <EntryBox own={own} onClose={() => setOpen(false)} onSaved={(_, s) => (setOpen(false), setSaid(s))} />}
    </>
  );
}
