import { Block, Bone, Bones, FigureBones, RowBones, SearchBones } from "@/ui/skeleton";
import { PartiesHead } from "../heads";

export default function Loading() {
  return (
    <>
      <PartiesHead />
      <Bones>
        <SearchBones label="Name or phone number" />
        <div className="flex flex-wrap gap-2">{["Due now", "Who owes", "Everyone", "Suppliers"].map((t) => <span key={t} className="chip text-muted">{t}{t !== "Who owes" && <Bone w={34} />}</span>)}</div>
        <FigureBones><div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Block key={i} className="h-[62px] rounded-[14px] bg-white!" />)}</div></FigureBones>
        <div className="lg:hidden"><RowBones tag /></div>
        <table className="table max-lg:hidden">
          <thead><tr>{["Party", "Last paid", "Up to 30 days", "31 to 60", "61 to 90", "Over 90", "Owes"].map((t, i) => <th key={t} className={i > 1 ? "num" : ""}>{t}</th>)}</tr></thead>
          <tbody>{[150, 120, 180, 135, 165, 110].map((w) => <tr key={w}><td><span className="flex items-center gap-3"><Block className="size-[42px] shrink-0 rounded-xl" /><span><span className="block"><Bone w={w} /></span><span className="hint block"><Bone w={90} /></span></span></span></td><td><Bone w={60} /></td><td /><td /><td /><td className="num"><Bone w={64} /></td><td className="num"><Bone w={76} /></td></tr>)}</tbody>
        </table>
      </Bones>
    </>
  );
}
