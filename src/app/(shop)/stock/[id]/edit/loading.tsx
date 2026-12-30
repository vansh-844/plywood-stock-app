import { BarBones, Bones, FieldBones } from "@/ui/skeleton";
import { UpTitle } from "@/ui/up";

export default function Loading() {
  return <div className="page max-w-[760px]"><UpTitle title="Change item" /><Bones><FieldBones fields={["Name"]} /><FieldBones className="sm:grid-cols-3" fields={[{ label: "Price", hint: "Before GST" }, "GST", { label: "HSN code", hint: "Your accountant knows it" }]} /><BarBones label="Save item" /></Bones></div>;
}
