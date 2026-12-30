import { Block, Bone, Bones, TitleBones, TotalBones } from "@/ui/skeleton";

export default function Loading() {
  return (
    <div className="page max-w-[860px]">
      <TitleBones title="Purchase" name back="/purchases" buttons={1} />
      <Bones>
        <div className="list">
          {[170, 140].map((w) => (
            <div key={w} className="row flex-wrap">
              <Block className="size-[42px] shrink-0 rounded-xl" /><span className="min-w-44 flex-1"><span className="name"><Bone w={w} /></span><span className="hint mt-0.5 block"><Bone w={70} /></span></span>
              <span className="owner-only w-44 max-md:w-full max-md:pl-[55px]"><span className="mb-1 block text-[14px]"><Bone w={90} /></span><Block className="h-12 w-full rounded-xl bg-soft!" /></span>
            </div>
          ))}
        </div>
        <div className="owner-only"><TotalBones /></div>
      </Bones>
    </div>
  );
}
