import { Bone, Bones, FigureBones, RowBones, TileBones } from "@/ui/skeleton";

/** One day of the shop. */
export const DayBones = ({ now }: { now?: boolean }) => (
  <Bones now={now}>
    <TileBones labels={["Sold", "New credit", "Cash from sales", "UPI, bank and cheque", "Old dues received", "Paid out"]} />
    <FigureBones label="Cash that should be in the drawer" sub />
    <div className="grid items-start gap-x-10 gap-y-4 lg:grid-cols-2">
      {["Due now", "Running low"].map((t) => <div key={t}><div className="flex min-h-11 items-center justify-between"><p className="text-xl font-bold">{t}</p><Bone w={90} /></div><RowBones n={4} /></div>)}
    </div>
  </Bones>
);
