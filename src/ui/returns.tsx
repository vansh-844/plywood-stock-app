import Link from "next/link";
import { Suspense } from "react";
import { showDay, today } from "@/lib/dates";
import { inr } from "@/lib/money";
import type { ReturnRow } from "@/server/queries";
import { Empty, Head, Words } from "./bits";
import { Avatar, Pic } from "./icons";
import { Chips, Finder, Pages, type Listing } from "./listing";
import { Bones, RowBones } from "./skeleton";

type Kind = "sale" | "purchase";
const PATHS = { sale: "/returns", purchase: "/purchase-returns" } as const;

/** All sale returns, or all purchase returns. The two pages look the same. `load` gets the rows. */
export function Returns({ kind, owner, f, load }: { kind: Kind; owner: boolean; f: Listing; load: () => Promise<{ rows: ReturnRow[]; more: boolean }> }) {
  const sale = kind === "sale", path = PATHS[kind];
  return (
    <>
      <Head title={sale ? "Sale returns" : "Purchase returns"} back={sale ? "/sales" : "/purchases"} />
      {owner && <Chips label="Which returns" items={[{ href: "/returns", text: "Sale returns", on: sale }, { href: "/purchase-returns", text: "Purchase returns", on: !sale }]} />}
      <Finder path={path} label={sale ? "Return, bill number or name" : "Return, purchase number or supplier"} q={f.q} day={f.day} today={today()} />
      <Suspense key={`${f.q} ${f.day} ${f.page}`} fallback={<Bones now><RowBones n={3} tag /></Bones>}><ReturnList kind={kind} f={f} load={load} /></Suspense>
    </>
  );
}

async function ReturnList({ kind, f: { q, day, page }, load }: { kind: Kind; f: Listing; load: () => Promise<{ rows: ReturnRow[]; more: boolean }> }) {
  const { rows, more } = await load(), sale = kind === "sale", path = PATHS[kind], now = today();
  return (
    <>
      {rows.length ? (
        <div className="list">
          {rows.map((r) => (
            <Link key={r.id} href={`${path}/${r.id}`} prefetch={false} className="row">
              {sale ? <Avatar name={r.name || "Walk-in"} /> : <Pic name="truck" />}
              <Words name={r.name || "Walk-in"} sub={`${r.number}, ${showDay(r.day, now)}, for ${sale ? "bill" : "purchase"} ${r.against || "without a number"}, by ${r.by}`} />
              <span className="text-right"><span className="num amount block">{inr(r.total)}</span><span className="tag mt-1">{r.settle === "refund" ? "Money back" : "On account"}</span></span>
            </Link>
          ))}
        </div>
      ) : <Empty icon="ret">{q || day ? "No return matches" : sale ? "No sale returns yet. Open a bill and press Return items." : "No purchase returns yet. Open a purchase and press Send items back."}</Empty>}
      <Pages path={path} page={page} more={more} keep={{ q, day }} />
    </>
  );
}
