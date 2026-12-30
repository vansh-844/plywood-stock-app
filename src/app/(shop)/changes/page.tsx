import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { showTime } from "@/lib/dates";
import { read, signedIn } from "@/server/auth";
import { changes } from "@/server/queries";
import { Empty, Head, SearchBox, Words } from "@/ui/bits";
import { Icon, Pic, type IconName } from "@/ui/icons";
import { Bones, RowBones } from "@/ui/skeleton";

export const metadata: Metadata = { title: "Who changed what" };

/** The picture of a line, by the page it opens */
const PICS: [string, IconName][] = [["/bills", "bill"], ["/returns", "ret"], ["/purchase-returns", "ret"], ["/purchases", "truck"], ["/customers", "customers"], ["/payments", "payments"], ["/stock", "stock"], ["/suppliers", "truck"], ["/today", "lock"], ["/settings/people", "user"], ["/settings", "shop"]];

export default async function Page({ searchParams }: PageProps<"/changes">) {
  const p = await searchParams, q = String(p.q ?? ""), before = Math.trunc(Number(p.before)) || undefined;
  await signedIn({ owner: true });
  return (
    <>
      <Head title="Who changed what" sub="Nobody can edit or delete this list" back="/today" />
      <Form action="/changes" prefetch={false} className="flex items-center gap-2.5"><SearchBox key={q} label="Name, bill number or word" name="q" defaultValue={q} /><button className="btn min-h-[58px] shrink-0">Find</button></Form>
      <Suspense key={`${q} ${before ?? ""}`} fallback={<Bones now><RowBones n={10} amount={false} /></Bones>}><Changes q={q} before={before} /></Suspense>
    </>
  );
}

async function Changes({ q, before }: { q: string; before: number | undefined }) {
  const rows = await read((ctx) => changes(ctx, { q, before }), { owner: true });
  return (
    <>
      {rows.length ? <div className="list">{rows.map((r) => (
        <div key={r.seq} className="row"><Pic name={PICS.find(([at]) => r.link?.startsWith(at))?.[1] ?? "clock"} /><Words name={r.link ? <Link className="hover:underline" prefetch={false} href={r.link}>{r.summary}</Link> : r.summary} sub={`${r.by}, ${showTime(r.at)}`} /></div>
      ))}</div> : <Empty icon="search">Nothing matches</Empty>}
      {rows.length === 100 && <Link className="btn self-start" href={`/changes?${new URLSearchParams({ q, before: String(rows[99].seq) })}`}>Older<Icon name="next" size={18} weight={2.2} /></Link>}
    </>
  );
}
