import { Bones, FieldBones, TitleBones } from "@/ui/skeleton";
import { SummaryBones } from "../day-bones";

export default function Loading() {
  return (
    <>
      <TitleBones title="Close the day" back="/today" buttons={1} />
      <Bones>
        <div className="grid items-start gap-7 md:grid-cols-[minmax(0,1fr)_320px] lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-9">
          <SummaryBones />
          <div className="panel space-y-3.5"><h2>Count the cash</h2><FieldBones fields={["Cash you counted"]} /></div>
        </div>
      </Bones>
    </>
  );
}
