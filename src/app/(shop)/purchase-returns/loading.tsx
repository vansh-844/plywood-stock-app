import { Bones, RowBones, SearchBones, TitleBones } from "@/ui/skeleton";

export default function Loading() {
  return <><TitleBones title="Purchase returns" sub={false} back="/purchases" /><Bones><div className="owner-only flex flex-wrap gap-2"><span className="chip text-muted">Sale returns</span><span className="chip text-muted">Purchase returns</span></div><SearchBones label="Return, purchase number or supplier" date button="Show" /><RowBones n={3} tag /></Bones></>;
}
