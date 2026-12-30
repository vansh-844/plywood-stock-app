import { Head } from "@/ui/bits";
import { Bones, RowBones } from "@/ui/skeleton";

export default function Loading() {
  return (
    <div className="page max-w-[760px]"><Head title="People and phones" back="/settings" />
      <Bones>{["Workers", "Phones and laptops"].map((t) => <div key={t}><p className="flex min-h-11 items-center text-xl font-bold">{t}</p><RowBones n={3} amount={false} /></div>)}</Bones>
    </div>
  );
}
