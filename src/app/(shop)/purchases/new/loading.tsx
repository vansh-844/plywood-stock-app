import { Head } from "@/ui/bits";
import { BarBones, Bones, FieldBones, SearchBones } from "@/ui/skeleton";

export default function Loading() {
  return <div className="page max-w-[860px]"><Head title="New purchase" back="/purchases" /><Bones><FieldBones className="gap-3.5! lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)]" fields={["Supplier", "Their bill number", "Date"]} /><SearchBones label="Item name, like 18 ply" /><FieldBones fields={["Remarks"]} /><p className="hint owner-only text-[15px]">The total is added to what the shop owes the supplier. Rates can be added later. Workers never see them.</p><BarBones label="Save purchase" /></Bones></div>;
}
