import { Bones, RowBones, SearchBones, TitleBones } from "@/ui/skeleton";

export default function Loading() {
  return <><TitleBones title="Sale returns" sub={false} back="/sales" /><Bones><div className="owner-only flex flex-wrap gap-2"><span className="chip text-muted">Sale returns</span><span className="chip text-muted">Purchase returns</span></div><SearchBones label="Return, bill number or name" date button="Show" /><RowBones n={3} tag /></Bones></>;
}
