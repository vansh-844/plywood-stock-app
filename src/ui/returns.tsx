import Link from "next/link";
import { showDay } from "@/lib/dates";
import { inr } from "@/lib/money";
import type { ReturnRow } from "@/server/queries";
import { Empty, Head, Words } from "./bits";
import { Avatar, Pic } from "./icons";
import { Chips, Finder, Pages } from "./listing";

/** All sale returns, or all purchase returns. The two pages look the same. */
export function ReturnList({ kind, owner, rows, more, q, day, page, today }: { kind: "sale" | "purchase"; owner: boolean; rows: ReturnRow[]; more: boolean; q: string; day: string; page: number; today: string }) {
  const sale = kind === "sale", path = sale ? "/returns" : "/purchase-returns";
  return (
    <>
      <Head title={sale ? "Sale returns" : "Purchase returns"} back={sale ? "/" : "/purchases"} />
      {owner && <Chips label="Which returns" items={[{ href: "/returns", text: "Sale returns", on: sale }, { href: "/purchase-returns", text: "Purchase returns", on: !sale }]} />}
      <Finder label={sale ? "Return, bill number or name" : "Return, purchase number or supplier"} q={q} day={day} today={today} />
      {rows.length ? (
        <div className="list">
          {rows.map((r) => (
            <Link key={r.id} href={`${path}/${r.id}`} className="row">
              {sale ? <Avatar name={r.name || "Walk-in"} /> : <Pic name="truck" />}
              <Words name={r.name || "Walk-in"} sub={`${r.number}, ${showDay(r.day, today)}, for ${sale ? "bill" : "purchase"} ${r.against || "without a number"}, by ${r.by}`} />
              <span className="text-right"><span className="num amount block">{inr(r.total)}</span><span className="tag mt-1">{r.settle === "refund" ? "Money back" : "On account"}</span></span>
            </Link>
          ))}
        </div>
      ) : <Empty icon="ret">{q || day ? "No return matches" : sale ? "No sale returns yet. Open a bill and press Return items." : "No purchase returns yet. Open a purchase and press Send items back."}</Empty>}
      <Pages path={path} page={page} more={more} keep={{ q, day }} />
    </>
  );
}
