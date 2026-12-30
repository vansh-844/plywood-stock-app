import { Block, Bones, SearchBones } from "@/ui/skeleton";
import { StockHead } from "../heads";
import { StockRowBones } from "./stock-rows";

export default function Loading() {
  return (
    <>
      <StockHead />
      <Bones>
        <SearchBones label="Item name, like 18 ply" />
        <div className="-mx-[var(--side)] flex gap-2 overflow-hidden px-[var(--side)] py-1 md:mx-0 md:px-0"><span className="chip shrink-0 text-muted">Running low</span>{[88, 104, 92, 110].map((w) => <span key={w} style={{ width: w }} className="shrink-0"><Block className="h-11 w-full rounded-full bg-soft!" /></span>)}</div>
        <StockRowBones n={9} />
      </Bones>
    </>
  );
}
