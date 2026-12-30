import { Bone, Bones, ButtonBones, RowBones, TitleBones } from "@/ui/skeleton";

/** The words of the buttons, and who has them */
const BUTTONS = [["New purchase", ""], ["Pay them", "pay-out-only"], ["A party paid them", "pay-out-only"], ["Change the balance", "owner-only"]];

export default function Loading() {
  return (
    <>
      <TitleBones back="/customers?show=suppliers"><ButtonBones className="btn-big w-40" /></TitleBones>
      <Bones>
        <div className="grid items-start gap-x-9 gap-y-4 lg:grid-cols-[350px_minmax(0,1fr)]">
          <div className="space-y-4">
            <div className="panel">
              <div className="owner-only mb-4"><p className="text-[15px]"><Bone w={130} /></p><p className="huge"><Bone w={180} /></p></div>
              <div className="grid gap-2.5">{BUTTONS.map(([t, who]) => <span key={t} className={`btn btn-big btn-white text-muted! ${who}`}>{t}</span>)}</div>
            </div>
            <div><p className="flex min-h-11 items-center text-xl font-bold">Purchases</p><RowBones n={3} pic={false} /></div>
          </div>
          <div className="owner-only max-lg:hidden"><p className="flex min-h-11 items-center text-xl font-bold">History</p><RowBones /></div>
        </div>
      </Bones>
    </>
  );
}
