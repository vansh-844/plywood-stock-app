import { Head } from "@/ui/bits";
import { Bones, RowBones, SearchBones } from "@/ui/skeleton";

export default function Loading() {
  return <><Head title="Who changed what" sub="Nobody can edit or delete this list" back="/today" /><Bones><SearchBones label="Name, bill number or word" button="Find" /><RowBones n={10} amount={false} /></Bones></>;
}
