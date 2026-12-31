import { Block, Bone, Bones, RowBones, SearchBones } from "@/ui/skeleton";
import { SalesHead } from "../heads";

export default function Loading() {
  return (
    <>
      <SalesHead />
      <Bones>
        <SearchBones label="Bill number, name or phone" date button="Show" />
        <div className="flex gap-2">{["All", "Retail", "Wholesale"].map((t) => <span key={t} className="chip text-muted">{t}</span>)}</div>
        <div>
          <div className="flex items-center justify-between gap-3"><div><p className="text-xl leading-[1.25] font-bold"><Bone w={84} /></p><p className="hint mt-0.5 text-[15px]"><Bone w={160} /></p></div><Block className="h-11 w-32 shrink-0 rounded-xl" /></div>
          <RowBones label />
        </div>
      </Bones>
    </>
  );
}
