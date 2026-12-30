import { Head } from "@/ui/bits";
import { BarBones, Block, Bones, FieldBones } from "@/ui/skeleton";

export default function Loading() {
  return <div className="page max-w-[640px]"><Head title="New party" back="/customers" /><Bones><div className="seg"><span className="bg-white">Buyer</span><span className="text-muted">Supplier</span></div><FieldBones fields={[{ label: "Name" }, { label: "Phone number", hint: "Tells apart two people with the same name" }, { label: "Address", tall: true }]} /><Block className="h-[52px] w-full rounded-xl bg-soft!" /><FieldBones className="owner-only sm:grid-cols-2" fields={[{ label: "Credit limit", hint: "Bills stop above this. 0 means no credit" }, { label: "Payment days", hint: "Days they have to pay a bill" }]} /><BarBones label="Save party" /></Bones></div>;
}
