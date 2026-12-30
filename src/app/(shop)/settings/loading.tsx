import { Bones, RowBones, TitleBones } from "@/ui/skeleton";

export default function Loading() {
  return <div className="page max-w-[640px]"><TitleBones /><Bones><RowBones n={4} amount={false} /></Bones></div>;
}
