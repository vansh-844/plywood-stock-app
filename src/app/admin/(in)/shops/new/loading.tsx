import { Head } from "@/ui/bits";
import { Bones, FieldBones } from "@/ui/skeleton";

export default function Loading() {
  return <><Head title="New shop" back="/admin" /><Bones><FieldBones fields={["Shop name", "State"]} /><span className="btn btn-main min-h-[60px] w-full bg-soft2! text-muted!">Create shop</span></Bones></>;
}
