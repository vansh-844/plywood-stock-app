/** Reads rows copied from Excel or saved as CSV. Row numbers match what Excel shows. */
import { PIECE_UNITS } from "./gst";
import { isDay } from "./dates";
import { parseQty, parseRupees } from "./money";

export function parseTable(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const first = t.slice(0, t.indexOf("\n") + 1 || undefined);
  const sep = first.includes("\t") ? "\t" : first.split(";").length > first.split(",").length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const end = () => (row.push(cell.trim()), (cell = ""));
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (t[i + 1] === '"') (cell += '"', i++);
      else quoted = false;
    } else if (c === '"' && !cell.trim()) (quoted = true, cell = "");
    else if (c === sep) end();
    else if (c === "\n") (end(), rows.push(row), (row = []));
    else cell += c;
  }
  end();
  rows.push(row);
  while (rows.length && rows[rows.length - 1].every((c) => !c)) rows.pop();
  return rows;
}

type Problem = { row: number; text: string };
export const PRODUCT_COLUMNS = ["Name", "Type", "Brand", "Grade", "Thickness mm", "Sold by", "Size", "Price", "GST %", "HSN", "Stock", "Low level"];
export const CUSTOMER_COLUMNS = ["Name", "Phone", "Address", "GST number", "Owes", "Since", "Credit limit", "Payment days"];

const key = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
function columns(rows: string[][], needed: string[], problems: Problem[]) {
  const head = rows[0].map(key);
  for (const n of needed) if (!head.includes(key(n))) problems.push({ row: 1, text: `The column "${n}" is missing` });
  return (r: string[], n: string) => r[head.indexOf(key(n))] ?? "";
}

/** "8x4 ft", "84 × 36 in", "8*4" (feet) */
export function readSize(s: string): { length: number; width: number; dimUnit: "ft" | "in" } | null {
  const m = s.toLowerCase().match(/^(\d+(?:\.\d{1,2})?)\s*[x×*]\s*(\d+(?:\.\d{1,2})?)\s*(ft|feet|in|inch|inches|")?$/);
  if (!m || !+m[1] || !+m[2]) return null;
  return { length: +m[1], width: +m[2], dimUnit: m[3] && m[3] !== "ft" && m[3] !== "feet" ? "in" : "ft" };
}

export type ProductRow = {
  name: string; category: string; brand: string; grade: string; thicknessMm: number | null; unit: "sqft" | "each"; dimUnit: "ft" | "in" | null;
  word: string; uqc: string; allowFraction: boolean; rate: number; gstBp: number; hsn: string;
  sizes: { length: number | null; width: number | null; opening: number; lowLevel: number | null }[];
};

/** Rows with the same name are sizes of one item. */
export function readProducts(rows: string[][]): { items: { row: number; value: ProductRow }[]; problems: Problem[] } {
  const problems: Problem[] = [];
  const get = columns(rows, ["Name", "Sold by", "Price", "GST %", "Stock"], problems);
  if (problems.length) return { items: [], problems };
  const byName = new Map<string, { row: number; value: ProductRow }>();
  rows.slice(1).forEach((r, i) => {
    const row = i + 2;
    if (r.every((c) => !c)) return;
    const bad = (text: string) => void problems.push({ row, text });
    const name = get(r, "Name");
    if (!name) return bad("The name is missing");
    const by = key(get(r, "Sold by"));
    const area = ["sqft", "squarefoot", "squarefeet", "sft"].includes(by);
    const piece = PIECE_UNITS.find((u) => u.word === by || u.word + "s" === by || (u.word === "piece" && ["pc", "pcs", "nos"].includes(by)));
    if (!area && !piece) return bad('"Sold by" must be sq ft, piece, sheet, box, kg or another unit from the example');
    const size = readSize(get(r, "Size"));
    if (area && !size) return bad("Write the size like 8x4 ft or 84x36 in");
    const rate = parseRupees(get(r, "Price"));
    if (rate === null) return bad("Check the price");
    const gst = parseQty(get(r, "GST %").replace("%", ""));
    if (gst === null) return bad("Check the GST %");
    const stock = get(r, "Stock") ? parseQty(get(r, "Stock")) : 0;
    if (stock === null) return bad("Check the stock count");
    const low = get(r, "Low level") ? parseQty(get(r, "Low level")) : null;
    if (get(r, "Low level") && low === null) return bad("Check the low level");
    const thick = get(r, "Thickness mm").replace(/\s*mm$/i, "");
    const thicknessMm = thick ? parseQty(thick) : null;
    if (thick && !thicknessMm) return bad("Check the thickness");
    const category = get(r, "Type");
    const value: ProductRow = {
      name, category, brand: get(r, "Brand"), grade: get(r, "Grade"), thicknessMm, unit: area ? "sqft" : "each", dimUnit: area ? size!.dimUnit : null,
      word: area ? (/door/i.test(category + name) ? "door" : "sheet") : piece!.word, uqc: area ? "NOS" : piece!.uqc, allowFraction: !area && piece!.fraction,
      rate, gstBp: Math.round(gst * 100), hsn: get(r, "HSN").replace(/\s/g, ""), sizes: [],
    };
    const have = byName.get(name.toLowerCase());
    if (have) {
      if (!area) return bad(`${name} is there twice`);
      const v = have.value;
      if (v.rate !== value.rate || v.gstBp !== value.gstBp || v.dimUnit !== value.dimUnit || v.unit !== value.unit)
        return bad(`${name} has a different price, GST or unit in row ${have.row}. Sizes of one item share these`);
      if (v.sizes.some((s) => s.length === size!.length && s.width === size!.width)) return bad(`${name} has this size twice`);
    }
    const target = have ?? { row, value };
    target.value.sizes.push({ length: size && area ? size.length : null, width: size && area ? size.width : null, opening: stock, lowLevel: low });
    byName.set(name.toLowerCase(), target);
  });
  return { items: [...byName.values()], problems };
}

/** 2026-04-01, 01/04/2026 or 1-4-2026. Day first, as in India. */
export function readDay(s: string): string | null {
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  const d = m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : s;
  return isDay(d) ? d : null;
}

export type CustomerRow = { name: string; phone: string; address: string; gstin: string; opening: number; openingDate: string | null; creditLimit?: number; paymentDays?: number };
export function readCustomers(rows: string[][]): { items: { row: number; value: CustomerRow }[]; problems: Problem[] } {
  const problems: Problem[] = [];
  const get = columns(rows, ["Name", "Owes"], problems);
  if (problems.length) return { items: [], problems };
  const items: { row: number; value: CustomerRow }[] = [];
  rows.slice(1).forEach((r, i) => {
    const row = i + 2;
    if (r.every((c) => !c)) return;
    const bad = (text: string) => void problems.push({ row, text });
    if (!get(r, "Name")) return bad("The name is missing");
    const owes = get(r, "Owes"), minus = /^\s*-/.test(owes);
    const opening = owes ? parseRupees(owes.replace("-", "")) : 0;
    if (opening === null) return bad("Check what they owe");
    const openingDate = get(r, "Since") ? readDay(get(r, "Since")) : null;
    if (get(r, "Since") && !openingDate) return bad("Write the date like 25/12/2026");
    const limit = get(r, "Credit limit") ? parseRupees(get(r, "Credit limit")) : undefined;
    if (limit === null) return bad("Check the credit limit");
    const days = get(r, "Payment days") ? parseQty(get(r, "Payment days")) : undefined;
    if (days === null) return bad("Check the payment days");
    items.push({ row, value: { name: get(r, "Name"), phone: get(r, "Phone"), address: get(r, "Address"), gstin: get(r, "GST number"), opening: minus ? -opening : opening, openingDate, creditLimit: limit, paymentDays: days } });
  });
  return { items, problems };
}
