"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dialog } from "@/ui/dialog";
import { Icon } from "@/ui/icons";
import { SupplierForm } from "@/ui/people";

export function EditSupplier({ start, owner }: { start: { id: string; name: string; phone: string; address: string; gstin: string | null; opening: number | null }; owner: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-big" onClick={() => setOpen(true)}><Icon name="edit" size={19} />Change details</button>
      {open && <Dialog title="Change supplier" onClose={() => setOpen(false)}><SupplierForm owner={owner} start={start} onSaved={() => (setOpen(false), router.refresh())} /></Dialog>}
    </>
  );
}
