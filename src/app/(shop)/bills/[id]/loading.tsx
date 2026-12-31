import { Block, Bone, Bones, RowBones, TitleBones, TotalBones } from "@/ui/skeleton";

export default function Loading() {
  return (
    <>
      <TitleBones title="Bill" name back="/sales" buttons={3} />
      <Bones>
        <div className="grid items-start gap-x-8 gap-y-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-4">
            <div className="flex items-center gap-3.5"><Block className="size-12 shrink-0 rounded-[14px]" /><div className="flex-1"><p className="text-[17.5px] leading-snug"><Bone w={180} /></p><p className="hint"><Bone w={220} /></p></div></div>
            <RowBones n={4} />
          </div>
          <div className="space-y-4"><TotalBones /><Block className="h-[54px] w-full rounded-[14px]" /></div>
        </div>
      </Bones>
    </>
  );
}
