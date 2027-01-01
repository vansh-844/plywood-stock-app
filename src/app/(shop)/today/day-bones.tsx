import { Block, Bone, Bones, FigureBones, RowBones, TileBones } from "@/ui/skeleton";

export const SummaryBones = () => (
  <div className="flex flex-col gap-3">
    <div className="flex items-center justify-between"><p className="title font-bold"><Bone w={170} /></p><Block className="h-6 w-28 rounded-[7px]" /></div>
    <div className="seg md:w-[540px] md:max-w-full">{["Cash", "UPI", "Bank"].map((t) => <span key={t} className="min-h-[56px]!">{t}</span>)}</div>
    <RowBones n={6} />
  </div>
);

/** One day of the shop. */
export const DayBones = ({ now }: { now?: boolean }) => (
  <Bones now={now}>
    <FigureBones label="Cash that should be in the drawer" sub />
    <TileBones labels={["Sold", "New credit", "Cash at home"]} />
    <SummaryBones />
  </Bones>
);
