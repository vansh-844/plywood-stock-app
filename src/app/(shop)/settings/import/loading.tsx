import { Head } from "@/ui/bits";
import { Block, Bones } from "@/ui/skeleton";

export default function Loading() {
  return <div className="page max-w-[760px]"><Head title="Upload a sheet" back="/settings" /><Bones><Block className="h-[52px] w-full rounded-[14px]" /><Block className="h-40 w-full rounded-[18px] bg-soft!" /></Bones></div>;
}
