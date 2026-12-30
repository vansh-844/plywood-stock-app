"use client";
import { useRouter } from "next/navigation";
import { CustomerForm, type CustomerValues } from "@/ui/people";

export function EditCustomer(p: { start: Partial<CustomerValues>; owner: boolean; shopState: string; defaultLimit?: number }) {
  const router = useRouter();
  return <CustomerForm page {...p} onSaved={(c) => (router.replace(`/customers/${c.id}`), router.refresh())} />;
}
