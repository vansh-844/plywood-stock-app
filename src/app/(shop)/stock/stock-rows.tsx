import Link from "next/link";
import { count, rateUnit, sizeText } from "@/lib/labels";
import { inr } from "@/lib/money";
import type { Item, Size } from "@/server/queries";
import { goodsIcon, Pic } from "@/ui/icons";
import { Block, Bone } from "@/ui/skeleton";

const isLow = (s: Size) => s.low !== null && s.qty <= s.low;
const ROW = "row flex-wrap items-start md:flex-nowrap md:items-center", SIZES = "flex flex-wrap gap-1.5 max-md:order-3 max-md:basis-full max-md:pl-[55px] md:flex-[1.4]";

export const StockRow = ({ i }: { i: Item }) => (
  <Link href={`/stock/${i.id}`} prefetch={false} className={ROW}>
    <Pic name={goodsIcon(i.word)} />
    <span className="min-w-0 flex-1"><span className="name">{i.name}</span><span className="hint block">{[i.brand, i.grade].filter(Boolean).join(", ") || i.category}</span></span>
    <span className={SIZES}>
      {i.sizes.map((s) => { const few = isLow(s) || s.qty <= 0; return (
        <span key={s.id} className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-[9px] px-2.5 text-[14.5px] whitespace-nowrap ${few ? "bg-warn text-warn-ink" : "bg-soft"}`}>{s.length ? <span className={few ? "" : "text-muted"}>{sizeText(s, i.dimUnit)}</span> : ""}{" "}<b>{s.length ? s.qty : count(s.qty, i.word)}</b>{isLow(s) && <span className="font-semibold"> low</span>}</span>
      ); })}
    </span>
    <span className="num amount md:w-36">{inr(i.rate)}<span className="text-base font-medium text-muted"> / {rateUnit(i.unit, i.word)}</span></span>
  </Link>
);

/** Rows that are on their way. */
export const StockRowBones = ({ n }: { n: number }) => (
  <div className="list">
    {Array.from({ length: n }, (_, i) => (
      <div key={i} className={ROW}>
        <Block className="size-[42px] shrink-0 rounded-xl" />
        <span className="min-w-0 flex-1"><span className="name"><Bone w={`${[78, 60, 88, 66, 72][i % 5]}%`} /></span><span className="hint block"><Bone w={`${[44, 36, 52][i % 3]}%`} /></span></span>
        <span className={SIZES}><Block className="h-[30px] w-[84px] rounded-[9px] bg-soft!" /></span>
        <span className="num amount md:w-36"><Bone w={92} /></span>
      </div>
    ))}
  </div>
);
