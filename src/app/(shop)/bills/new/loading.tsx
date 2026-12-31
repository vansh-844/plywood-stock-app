import { Head } from "@/ui/bits";
import { NewBillBones } from "./new-bill-bones";

export default function Loading() {
  return <div className="page max-w-[720px]"><Head title="New bill" back="/sales" /><NewBillBones /></div>;
}
