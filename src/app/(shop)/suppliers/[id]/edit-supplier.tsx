"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dialog } from "@/ui/dialog";
import { SupplierForm } from "@/ui/people";

export function EditSupplier({ start }: { start: { id: string; name: string; phone: string; address: string; gstin: string | null } }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="link" onClick={() => setOpen(true)}>Change details</button>
      {open && <Dialog title="Change supplier" onClose={() => setOpen(false)}><SupplierForm start={start} onSaved={() => (setOpen(false), router.refresh())} /></Dialog>}
    </>
  );
}
