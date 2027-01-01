import "server-only";
import type { Tx } from "./db";

const adjusted = (who: "customer" | "supplier") =>
  `select a.id from adjustments a left join ${who}_entries e on e.adjustment_id = a.id where a.${who}_id is not null group by a.id
    having coalesce(sum(e.amount), 0) <> case when a.status <> 'ok' then 0 when a.kind = 'direct' then -a.amount else a.amount end`;

/** Things that must always be true. Run by scripts/check-books.ts and after every database test. */
const CHECKS: Record<string, string> = {
  "stock differs from its history":
    "select s.id from stock_items s left join stock_movements m on m.stock_item_id = s.id group by s.id having s.qty <> coalesce(sum(m.delta), 0)",
  "balance differs from its history":
    "select c.id from customers c left join customer_entries e on e.customer_id = c.id group by c.id having c.balance <> coalesce(sum(e.amount), 0)",
  "supplier balance differs from its history":
    "select s.id from suppliers s left join supplier_entries e on e.supplier_id = s.id group by s.id having s.balance <> coalesce(sum(e.amount), 0)",
  "purchase numbers have a gap or repeat":
    "select business_id::text || ' ' || fy as id from purchases where seq is not null group by business_id, fy having max(seq) <> count(*) or min(seq) <> 1",
  "purchase return numbers have a gap or repeat":
    "select business_id::text || ' ' || fy as id from purchase_returns group by business_id, fy having max(seq) <> count(*) or min(seq) <> 1",
  "more sent back than bought":
    "select i.id from purchase_items i join purchase_return_items r on r.purchase_item_id = i.id group by i.id having sum(r.qty) > i.qty",
  "purchase return differs from its lines":
    "select r.id from purchase_returns r join purchase_return_items i on i.purchase_return_id = r.id group by r.id having r.taxable <> sum(i.taxable) or r.gst <> sum(i.gst)",
  "purchase differs from the supplier's account":
    `select u.id from purchases u left join supplier_entries e on e.purchase_id = u.id and e.kind in ('purchase', 'purchase_change', 'purchase_cancel')
      where u.total is not null group by u.id having coalesce(sum(e.amount), 0) <> case when u.status = 'ok' then u.total else 0 end`,
  "bill numbers have a gap or repeat":
    "select business_id::text || ' ' || fy as id from bills group by business_id, fy having max(seq) <> count(*) or min(seq) <> 1",
  "credit note numbers have a gap or repeat":
    "select business_id::text || ' ' || fy as id from credit_notes group by business_id, fy having max(seq) <> count(*) or min(seq) <> 1",
  "bill differs from its lines":
    `select b.id from bills b join bill_items i on i.bill_id = b.id group by b.id
      having b.taxable <> sum(i.taxable) or b.cgst <> sum(i.cgst) or b.sgst <> sum(i.sgst) or b.igst <> sum(i.igst) or b.gross <> sum(i.gross)`,
  "bill differs from the money taken with it":
    `select b.id from bills b where b.paid <> (select coalesce(sum(amount), 0) from payments where bill_id = b.id and at_sale) + (select coalesce(sum(amount), 0) from adjustments where bill_id = b.id)`,
  "a salary cut more than the advance":
    "select staff_id as id from cash_entries where status = 'ok' and staff_id is not null group by 1 having sum(case kind when 'advance' then amount else -cut end) < 0",
  "more cash brought back than was at home":
    "select business_id as id from cash_entries where status = 'ok' and kind = 'home' group by 1 having sum(case direction when 'out' then amount else -amount end) < 0",
  "more returned than sold":
    "select i.id from bill_items i join credit_note_items r on r.bill_item_id = i.id group by i.id having sum(r.qty) > i.qty",
  "direct payment or balance change differs from a party's account": adjusted("customer"),
  "direct payment or balance change differs from a supplier's account": adjusted("supplier"),
  "returns are worth more than the bill":
    "select b.id from bills b join credit_notes n on n.bill_id = b.id group by b.id having sum(n.total) > case when b.freight + b.other_charge = 0 then b.total else least(b.total, (b.taxable + b.cgst + b.sgst + b.igst + 50) / 100 * 100) end",
};

export async function checkBooks(tx: Tx): Promise<string[]> {
  const problems: string[] = [];
  for (const [what, sql] of Object.entries(CHECKS)) for (const r of await tx.many(sql)) problems.push(`${what}: ${r.id}`);
  return problems;
}
