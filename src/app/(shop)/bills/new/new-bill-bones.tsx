import { Pic } from "@/ui/icons";
import { Bones } from "@/ui/skeleton";

/** What a new bill can be. The page and what stands there while it opens say the same. */
export const KINDS = [["retail", "Retail", "A walk-in or a customer", "shop"], ["wholesale", "Wholesale", "A party, by name", "customers"]] as const;

/** The question a new bill starts with, before it can be answered. */
export const NewBillBones = ({ now }: { now?: boolean }) => (
  <Bones now={now}>
    <div className="grid gap-3 sm:grid-cols-2">
      {KINDS.map(([t, name, sub, icon]) => <div key={t} className="flex min-h-[104px] items-center gap-4 rounded-[20px] bg-soft p-5 text-muted [--fill:white]"><Pic name={icon} size={56} /><span className="min-w-0 flex-1"><span className="title block font-bold">{name}</span><span className="hint block text-[15.5px]">{sub}</span></span></div>)}
    </div>
  </Bones>
);
