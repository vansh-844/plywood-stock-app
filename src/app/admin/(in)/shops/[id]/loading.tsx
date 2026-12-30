import { Block, Bones, RowBones, TitleBones } from "@/ui/skeleton";

export default function Loading() {
  return <><TitleBones back="/admin" /><Bones><div className="grid gap-2.5 md:grid-cols-2 md:gap-3"><Block className="h-[58px] rounded-[14px]" /><Block className="h-[58px] rounded-[14px]" /></div><p className="flex min-h-11 items-center text-xl font-bold">Owners</p><RowBones n={2} amount={false} /></Bones></>;
}
