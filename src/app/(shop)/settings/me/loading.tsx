import { Head } from "@/ui/bits";
import { BarBones, Bones, FieldBones } from "@/ui/skeleton";

export default function Loading() {
  return <div className="page max-w-[520px]"><Head title="My PIN and password" back="/settings" /><Bones><FieldBones fields={["Current password", { label: "New PIN", hint: "4 to 6 digits. You type it on a worker's screen to say yes" }, { label: "New password", hint: "At least 8 letters or digits" }]} /><BarBones label="Save" /></Bones></div>;
}
