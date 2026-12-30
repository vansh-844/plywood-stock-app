import { Block, Bone, Bones, RowBones, SearchBones } from "@/ui/skeleton";
import { PurchasesHead } from "../heads";

export default function Loading() {
  return (
    <>
      <PurchasesHead />
      <Bones>
        <SearchBones label="Bill number or supplier" date button="Show" />
        <div>
          <div className="flex items-center justify-between gap-3"><div><p className="text-xl leading-[1.25] font-bold"><Bone w={84} /></p><p className="hint mt-0.5 text-[15px]"><Bone w={120} /></p></div><Block className="h-11 w-32 shrink-0 rounded-xl" /></div>
          <RowBones />
        </div>
      </Bones>
    </>
  );
}
