import { BarBones, Block, Bone, Bones, ChoiceBones } from "./skeleton";
import { UpTitle } from "./up";

/** Sending items back, from a bill or a purchase. The two look the same. */
export const ReturnBones = ({ title, all, choices, save }: { title: string; all: string; choices: { title: string; items: string[] }[]; save: string }) => (
  <div className="page max-w-[720px]">
    <UpTitle title={title} sub />
    <Bones>
      <span className="btn self-start text-muted">{all}</span>
      <div className="list">
        {[150, 190].map((w) => (
          <div key={w} className="row flex-wrap">
            <Block className="size-[42px] shrink-0 rounded-xl" /><span className="min-w-44 flex-1"><span className="name"><Bone w={w} /></span><span className="hint mt-0.5 block"><Bone w={200} /></span></span>
            <span className="max-md:ml-auto"><Block className="h-12 w-[186px] rounded-[14px]" /></span>
          </div>
        ))}
      </div>
      {choices.map((c) => <ChoiceBones key={c.title} {...c} />)}
      <BarBones label={save} />
    </Bones>
  </div>
);
