import { Block, Bone, Bones, ButtonBones, RowBones, TitleBones } from "@/ui/skeleton";

export default function Loading() {
  return (
    <>
      <TitleBones back="/stock"><ButtonBones className="owner-only" /><ButtonBones className="owner-only" /></TitleBones>
      <Bones>
        <div className="grid items-start gap-x-9 gap-y-4 lg:grid-cols-[380px_minmax(0,1fr)]">
          <div className="space-y-3">
            <div className="panel"><div className="flex items-center gap-3.5"><Block className="size-14 shrink-0 rounded-xl" /><div><p className="text-[30px] leading-[1.1]"><Bone w={150} /></p><p className="mt-1 text-[15px]"><Bone w={110} /></p></div></div><p className="mt-3.5 text-[15px]"><Bone w={200} /></p></div>
            <RowBones n={2} pic={false} amount={false} end={<><Block className="h-11 w-24 shrink-0 rounded-xl" /><Block className="h-11 w-[62px] shrink-0 rounded-xl" /></>} />
          </div>
          <div><p className="flex min-h-11 items-center text-xl font-bold">Stock history</p><RowBones n={6} /></div>
        </div>
      </Bones>
    </>
  );
}
