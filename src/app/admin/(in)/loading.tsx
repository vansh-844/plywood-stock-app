import Link from "next/link";
import { Icon } from "@/ui/icons";
import { Block, Bones, RowBones, TitleBones } from "@/ui/skeleton";

export default function Loading() {
  return <><TitleBones title="All shops"><Link className="btn btn-main" href="/admin/shops/new"><Icon name="plus" size={19} />New shop</Link></TitleBones><Bones><RowBones n={3} amount={false} end={<Block className="h-11 w-24 shrink-0 rounded-xl" />} /></Bones></>;
}
