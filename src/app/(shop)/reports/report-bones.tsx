import { Block, Bone, Bones, RowBones } from "@/ui/skeleton";

const TILES = ["Sales", "Profit on goods", "Money received", "Owed to the shop"];
const HEIGHTS = [46, 62, 55, 78, 66, 84, 70, 58, 74, 90, 68, 80];
/** The figures and the first report. */
export const ReportBones = ({ now }: { now?: boolean }) => (
  <Bones now={now}>
    <div className="grid grid-cols-2 gap-2 md:gap-3 lg:grid-cols-4">{TILES.map((l, i) => <div key={l} className="panel"><span className="block text-[15px] font-medium text-muted">{l}</span><span className="mt-1 block text-[26px] leading-tight font-bold"><Bone w={i % 2 ? 84 : 108} /></span><span className="hint mt-0.5 block"><Bone w={90} /></span></div>)}</div>
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5"><h2 className="flex min-h-11 items-center">Sales over time</h2><Block className="h-[52px] w-full rounded-[14px] md:w-60" /></div>
      <Block className="h-[52px] w-full rounded-xl bg-soft!" />
      <Block className="h-[52px] w-full rounded-[14px] md:w-72" />
      <p className="huge"><Bone w={190} /></p>
      <div className="flex h-[258px] items-end gap-3 pb-6 pl-[70px]">{HEIGHTS.map((h, i) => <Block key={i} className="flex-1 rounded-t-[4px]" />).map((b, i) => <span key={i} className="flex flex-1 [&>*]:h-full" style={{ height: `${HEIGHTS[i]}%` }}>{b}</span>)}</div>
    </div>
    <div className="grid items-start gap-x-10 gap-y-6 lg:grid-cols-2">{["Top items", "Top parties"].map((t) => <div key={t}><h2 className="flex min-h-11 items-center">{t}</h2><RowBones n={4} /></div>)}</div>
  </Bones>
);
