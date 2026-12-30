import { Head } from "@/ui/bits";
import { BarBones, Bones, FieldBones } from "@/ui/skeleton";

export default function Loading() {
  return (
    <div className="page max-w-[760px]">
      <Head title="New item" back="/stock" />
      <Bones>
        <div><p className="label">How is it sold?</p><div className="grid grid-cols-2 gap-2 text-muted"><span className="opt min-h-16"><span>By square foot</span><small>Ply, laminate, doors</small></span><span className="opt min-h-16"><span>By piece, box or kg</span><small>Hinges, nails, glue</small></span></div></div>
        <FieldBones fields={[{ label: "Name", hint: "Put the thickness in the name, like BWP ply 18 mm" }]} /><FieldBones className="grid-cols-2" fields={["Counted as", "Sizes are in"]} /><FieldBones className="sm:grid-cols-3" fields={[{ label: "Price per sq ft", hint: "Before GST" }, "GST", { label: "HSN code", hint: "Your accountant knows it" }]} /><BarBones label="Save item" />
      </Bones>
    </div>
  );
}
