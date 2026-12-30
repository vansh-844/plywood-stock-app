import { Icon } from "@/ui/icons";
import { Bones, TileBones, TitleBones } from "@/ui/skeleton";

export default function Loading() {
  return <><TitleBones title="GST," name sub={false} back="/today" buttons={2} /><Bones><TileBones labels={["Sales before tax", "CGST", "SGST", "IGST", "GST to report", "Cancelled bills"]} /><span className="btn btn-main min-h-[58px] self-start bg-soft2! text-muted! max-md:w-full"><Icon name="down2" />Download the Excel file</span></Bones></>;
}
