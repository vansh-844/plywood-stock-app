import { Bones, FigureBones, TitleBones, TotalBones } from "@/ui/skeleton";

export default function Loading() {
  return <div className="page max-w-[640px]"><TitleBones title="Override request" back="/today" /><Bones><FigureBones sub /><TotalBones rows={["Party", "Owes now", "Credit limit", "Payment days"]} /></Bones></div>;
}
