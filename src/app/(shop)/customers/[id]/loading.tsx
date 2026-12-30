import { Block, Bone, Bones, RowBones, TitleBones } from "@/ui/skeleton";

/** The words of the buttons, and who has them */
const BUTTONS = [["Take payment", ""], ["New bill", ""], ["They paid a supplier", "pay-out-only"], ["Change the balance", "owner-only"]];

export default function Loading() {
  return (
    <>
      <TitleBones back="/customers" buttons={1} />
      <Bones>
        <div className="grid items-start gap-x-9 gap-y-4 lg:grid-cols-[350px_minmax(0,1fr)]">
          <div className="space-y-4">
            <div className="panel">
              <p className="text-[15px]"><Bone w={60} /></p><p className="huge"><Bone w={180} /></p><p className="mt-1 text-[15.5px]"><Bone w={230} /></p><p className="mt-2.5"><Block className="h-6 w-40 rounded-[7px]" /></p>
              <div className="mt-4 grid gap-2.5">{BUTTONS.map(([t, who]) => <span key={t} className={`btn btn-big btn-white text-muted! ${who}`}>{t}</span>)}</div>
            </div>
            <div><p className="flex min-h-11 items-center text-xl font-bold"><Bone w={120} /></p><RowBones n={3} pic={false} /></div>
          </div>
          <div className="max-lg:hidden"><p className="flex min-h-11 items-center text-xl font-bold">History</p><RowBones /></div>
        </div>
      </Bones>
    </>
  );
}
