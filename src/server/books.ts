import "server-only";
import type { Tx } from "./db";

/** Things that must always be true. Run nightly by scripts/check-books.ts and after every database test. */
const CHECKS: Record<string, string> = {
  "stock differs from its history":
    "select s.id from stock_items s left join stock_movements m on m.stock_item_id = s.id group by s.id having s.qty <> coalesce(sum(m.delta), 0)",
  "balance differs from its history":
    "select c.id from customers c left join customer_entries e on e.customer_id = c.id group by c.id having c.balance <> coalesce(sum(e.amount), 0)",
  "bill numbers have a gap or repeat":
    "select business_id::text || ' ' || fy as id from bills group by business_id, fy having max(seq) <> count(*) or min(seq) <> 1",
  "credit note numbers have a gap or repeat":
    "select business_id::text || ' ' || fy as id from credit_notes group by business_id, fy having max(seq) <> count(*) or min(seq) <> 1",
  "bill differs from its lines":
    `select b.id from bills b join bill_items i on i.bill_id = b.id group by b.id
      having b.taxable <> sum(i.taxable) or b.cgst <> sum(i.cgst) or b.sgst <> sum(i.sgst) or b.igst <> sum(i.igst) or b.gross <> sum(i.gross)`,
  "bill differs from the money taken with it":
    "select b.id from bills b left join payments p on p.bill_id = b.id and p.at_sale group by b.id having b.paid <> coalesce(sum(p.amount), 0)",
  "more returned than sold":
    "select i.id from bill_items i join credit_note_items r on r.bill_item_id = i.id group by i.id having sum(r.qty) > i.qty",
  "returns are worth more than the bill":
    "select b.id from bills b join credit_notes n on n.bill_id = b.id group by b.id having sum(n.total) > b.total",
};

export async function checkBooks(tx: Tx): Promise<string[]> {
  const problems: string[] = [];
  for (const [what, sql] of Object.entries(CHECKS)) for (const r of await tx.many(sql)) problems.push(`${what}: ${r.id}`);
  return problems;
}
