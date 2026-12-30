"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CustomerForm, SupplierForm, type CustomerValues, type Usual } from "@/ui/people";

export function EditCustomer(p: { start: Partial<CustomerValues>; owner: boolean; shop: Usual }) {
  const router = useRouter();
  return <CustomerForm page {...p} onSaved={(c) => (router.replace(`/customers/${c.id}`), router.refresh())} />;
}

/** A new party is a buyer or a supplier. Someone who is both is added once as each. */
export function NewParty({ owner, shop, supplier }: { owner: boolean; shop: Usual; supplier: boolean }) {
  const router = useRouter();
  const [kind, setKind] = useState<"buyer" | "supplier">(supplier ? "supplier" : "buyer");
  return (
    <>
      <div className="seg" role="group" aria-label="Kind of party">
        {([["buyer", "Buyer"], ["supplier", "Supplier"]] as const).map(([k, name]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{name}</button>)}
      </div>
      {kind === "buyer" ? <EditCustomer start={{}} owner={owner} shop={shop} /> : <SupplierForm page start={{}} owner={owner} onSaved={(s) => (router.replace(`/suppliers/${s.id}`), router.refresh())} />}
    </>
  );
}
