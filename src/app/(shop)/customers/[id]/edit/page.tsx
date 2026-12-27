import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { read } from "@/server/auth";
import { isOwner } from "@/server/context";
import { account, shop } from "@/server/queries";
import { Head } from "@/ui/bits";
import { EditCustomer } from "../../edit-customer";

export const metadata: Metadata = { title: "Change customer" };

export default async function Page({ params }: PageProps<"/customers/[id]/edit">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { a, s, owner } = await read(async (ctx) => ({ a: await account(ctx, id), s: await shop(ctx), owner: isOwner(ctx) }));
  if (!a) notFound();
  const c = a.customer;
  return (
    <div className="mx-auto w-full max-w-xl space-y-4"><Head title="Change customer" back={`/customers/${id}`} />
      <EditCustomer owner={owner} shopState={s.stateCode} start={{ id, name: c.name, phone: c.phone, address: c.address, gstin: c.gstin ?? "", stateCode: c.stateCode ?? "", creditLimit: c.creditLimit, opening: c.opening }} />
    </div>
  );
}
