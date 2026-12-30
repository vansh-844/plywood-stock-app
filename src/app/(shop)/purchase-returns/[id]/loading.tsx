import { Bone, Bones, RowBones, TitleBones, TotalBones } from "@/ui/skeleton";

export default function Loading() {
  return <div className="page max-w-[720px]"><TitleBones title="Purchase return" name back="/purchase-returns" /><Bones><p className="text-[17px]"><Bone w={260} /></p><RowBones n={3} /><TotalBones /></Bones></div>;
}
