import { Head } from "@/ui/bits";
import { Bone, Bones } from "@/ui/skeleton";
import { OwnerTabs } from "../heads";
import { ReportBones } from "./report-bones";

export default function Loading() {
  return <><Head title="Reports" /><OwnerTabs at="reports" /><Bones className="flex-none!"><p className="flex min-h-11 items-center text-xl font-bold"><Bone w={230} /></p></Bones><ReportBones /></>;
}
