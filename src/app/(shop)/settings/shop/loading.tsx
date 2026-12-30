import { Head } from "@/ui/bits";
import { BarBones, Bones, FieldBones } from "@/ui/skeleton";

export default function Loading() {
  return <div className="page max-w-[680px]"><Head title="Shop details" back="/settings" /><Bones><FieldBones fields={["Shop name", { label: "Address", tall: true }, "Phone number"]} /><FieldBones className="sm:grid-cols-2" fields={["GST number", "State", { label: "Usual credit limit", hint: "For new parties. You can change it for each" }, "Usual payment days"]} /><BarBones label="Save" /></Bones></div>;
}
