/**
 * Reads the shop's earlier software (an Access 97 file, compact.mdb) and writes one file of rows for load.ts.
 *   npm i --no-save mdb-reader
 *   node scripts/old-software/convert.mjs path/to/copy-of-compact.mdb SHOP-ID STATE-CODE out.json.gz
 * Changes nothing. The output holds real customers and dues: keep it out of this repository. How it works: README.md here.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import { gzipSync } from "node:zlib";

const [, , file, shop, state, out] = process.argv;
if (!out || !/^[0-9a-f-]{36}$/.test(shop) || !/^\d{2}$/.test(state)) throw new Error("Give the .mdb file, the shop's id, its state code and the output file");
const { default: Reader } = await import("mdb-reader");
const db = new Reader(fs.readFileSync(file));
const table = (n) => db.getTable(n).getData();

/** The same thing always gets the same id, so a second run never doubles. Version 5, while the app's own ids are version 4 */
const NS = Buffer.from(shop.replace(/-/g, ""), "hex");
const id = (...key) => {
  const h = createHash("sha1").update(NS).update(`old-software:${key.join(":")}`).digest().subarray(0, 16);
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  return h.toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
};

const paise = (n) => Math.round((n ?? 0) * 100);
const qty3 = (n) => Math.round((n ?? 0) * 1000) / 1000;
const day = (s) => s.split(/\D/).reverse().join("-");
const text = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const at = (d, time = "") => {
  const m = /^(\d{1,2}):(\d{2})/.exec(time ?? "");
  return `${d}T${m && +m[1] < 24 && +m[2] < 60 ? `${m[1].padStart(2, "0")}:${m[2]}` : "12:00"}:00+05:30`;
};
const sum = (xs, f = (x) => x) => xs.reduce((a, x) => a + f(x), 0);
const group = (xs, f) => Map.groupBy(xs, f);
/** Splits an amount over weights so the parts add up exactly */
const split = (amount, weights) => {
  const all = sum(weights);
  let left = amount, w = all;
  return weights.map((x) => { const p = w ? Math.round((left * x) / w) : 0; left -= p; w -= x; return p; });
};
const RATES = [0, 500, 1200, 1800, 2800, 4000];
const rateOf = (taxable, tax) => (taxable ? RATES.find((r) => Math.abs((taxable * r) / 10_000 - tax) <= 100) ?? Math.round((tax * 10_000) / taxable) : 0);

const T = Object.fromEntries(["products", "stock_items", "customers", "suppliers", "bills", "bill_items", "credit_notes", "credit_note_items", "purchases", "purchase_items",
  "purchase_returns", "purchase_return_items", "payments", "stock_movements", "customer_entries", "supplier_entries"].map((n) => [n, []]));
const notes = {};
const count = (what, n = 1) => { notes[what] = (notes[what] ?? 0) + n; };
const USER = id("user");

// ---------------------------------------------------------------- what is there

const deleted = (r) => r.del_flag === "Y";
const vouchers = table("vchr").filter((v) => !deleted(v));
const live = new Set(vouchers.map((v) => v.svno));
const heads = table("inv_mas").filter((m) => !deleted(m) && live.has(m.svno));
const rows = table("inv_trans").filter((r) => live.has(r.svno));
const DAYS = heads.map((m) => day(m.bdate)).concat(vouchers.map((v) => day(v.bdate))).sort();
const FIRST = DAYS[0], LAST = DAYS.at(-1);
const BEFORE = new Date(Date.parse(`${FIRST}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

// ---------------------------------------------------------------- items

/** Made-to-size doors have rate_unit 9. They stay out, except one that is on an ordinary bill */
const MADE = 9;
const onBills = new Set(rows.filter((r) => ["S", "P", "SR", "PR"].includes(r.type)).map((r) => r.icode));
const kinds = new Map(table("loc").map((l) => [l.lcode ?? 0, text(l.lname, 40)]));
/** Charges typed as items. They have no stock, so none is counted for them */
const CHARGE = /^(GST|FREIGHT NEW|PRESSING CHARGE.*|CNC CUTTING|SIZE CUTT?ING|RTGS BY HDFC|CASH PAID)$/i;
const UNIT = { BOX: ["box", "BOX"], KG: ["kg", "KGS"], GM: ["gram", "GMS"], PKT: ["packet", "PAC"], SET: ["set", "SET"] };
const fraction = new Set(rows.filter((r) => r.type !== "SD" && qty3(r.qty) % 1).map((r) => r.icode));

function sizeOf(name, area) {
  for (const [, a, b] of name.matchAll(/(\d+(?:\.\d+)?)\s*[*xX]\s*(\d+(?:\.\d+)?)/g)) {
    const near = (x) => Math.abs(x - area) / area < 0.0006;
    if (near((a * b) / 144) && a >= 20) return ["in", +a, +b];
    if (near(+a * +b) && +a <= 12) return ["ft", +a, +b];
  }
  // Boards of 2440 x 1220 mm, which the old software counts as 32.04 sq ft
  if (Math.abs(area - 32.04) < 0.001) return ["ft", 8.01, 4];
  if (area === 32) return /32\s*["*]/.test(name) ? null : ["ft", 8, 4];
  return null;
}

const items = new Map();
for (const r of table("item")) {
  if (r.rate_unit === MADE && !onBills.has(r.icode)) { count("made-to-size doors left out"); continue; }
  if (r.rate_unit === MADE) count("made-to-size doors kept, they are on ordinary bills");
  const name = text(r.iname, 120), area = Math.round((r.srate1 || 1) * 1e4) / 1e4, size = sizeOf(name, area);
  const frac = fraction.has(r.icode) || !!(qty3(r.opqty) % 1), charge = CHARGE.test(name);
  const category = kinds.get(r.unit2_md ?? 0) ?? "";
  const [word, uqc] = size ? [/door/i.test(category + name) && !/skin/i.test(category) ? "door" : "sheet", "NOS"] : UNIT[String(r.unit ?? "").toUpperCase()] ?? ["piece", "NOS"];
  const it = { code: r.icode, name, area, size, charge, word, uqc, product: id("item", r.icode), stock: id("stock", r.icode), opening: qty3(r.opqty), rate: 0, cost: null };
  items.set(r.icode, it);
  if (size && frac) throw new Error(`Item ${r.icode} is a sheet with a part count`);
  it.row = {
    id: it.product, name, category, unit: size ? "sqft" : "each", dim_unit: size?.[0] ?? null, word, uqc, allow_fraction: !size && (frac || word === "kg" || word === "gram"), rate: 0, gst_bp: 0, last_cost: null,
  };
  T.products.push(it.row);
  T.stock_items.push({ id: it.stock, product_id: it.product, length: size?.[1] ?? null, width: size?.[2] ?? null, low_level: r.min > 0 ? qty3(r.min) : null });
  count(size ? "items by the square foot" : charge ? "items that are charges, without stock" : "items by the piece");
}
function extra(key, name) {
  const it = { code: key, name, area: 1, size: null, charge: true, word: "piece", uqc: "NOS", product: id("extra", key), stock: id("extra-stock", key), opening: 0 };
  T.products.push({ id: it.product, name, category: "Old software", unit: "each", dim_unit: null, word: "piece", uqc: "NOS", allow_fraction: false, rate: 0, gst_bp: 0, last_cost: null });
  T.stock_items.push({ id: it.stock, product_id: it.product, length: null, width: null, low_level: null });
  return it;
}
const FREIGHT = extra("freight", "Freight (old software)");
const DOORS = extra("doors", "Door bills (old software)");
const MISSING = extra("missing", "Difference on an old bill");
/** Paise for what the new app counts: a square foot, or one piece */
const unitRate = (it, rate) => paise(it.size ? rate : (rate ?? 0) * it.area);

const moves = [];
const move = (it, delta, kind, when, order, more = {}) => {
  if (it.charge || !qty3(delta)) return;
  moves.push({ when, order, row: { stock_item_id: it.stock, delta: qty3(delta), kind, at: when, user_id: USER, reason: "", bill_id: null, credit_note_id: null, purchase_id: null, purchase_return_id: null, ...more } });
};

// ---------------------------------------------------------------- parties

const byParty = group(vouchers, (v) => v.acode1);
const parties = new Map();
for (const a of table("account")) {
  const has = (...types) => (byParty.get(a.acode) ?? []).some((v) => types.includes(v.type));
  const opening = paise(a.opbal) * (a.dc === "C" ? -1 : 1), sales = has("S", "SD", "SR", "CR"), buys = has("P", "PR"), creditor = a.dc1 === "C";
  const isCustomer = sales || (!creditor && !buys), isSupplier = buys || (creditor && (!sales || has("CP") || opening < 0));
  const phones = String(a.contact ?? "").match(/(?<!\d)\d{10}(?!\d)/g) ?? [];
  if (phones.length > 1) count("parties with a second phone number, not kept");
  if (a.contact && !phones.length) count("parties whose phone number has not 10 digits, not kept");
  const p = {
    code: a.acode, name: text(a.aname, 120) || `Party ${a.acode}`, phone: phones[0] ?? "", address: text([a.add1, a.add2, a.add3].map((x) => text(x)).filter(Boolean).join(", "), 300),
    customer: isCustomer ? id("customer", a.acode) : null, supplier: isSupplier ? id("supplier", a.acode) : null,
    // Above 0: they owe the shop
    opening, before: 0, boughtBefore: 0,
  };
  parties.set(a.acode, p);
  if (p.customer) {
    if (!(a.disc2 > 0)) count("parties without a credit limit, given the shop's usual one");
    if (!(a.disc1 > 0)) count("parties without payment days, given the shop's usual ones");
    T.customers.push({ id: p.customer, name: p.name, phone: p.phone, address: p.address, credit_limit: a.disc2 > 0 ? paise(a.disc2) : null, payment_days: a.disc1 > 0 ? Math.min(365, Math.round(a.disc1)) : null });
  }
  if (p.supplier) T.suppliers.push({ id: p.supplier, name: p.name, phone: p.phone, address: p.address });
  count(p.customer && p.supplier ? "parties added as both customer and supplier" : p.customer ? "parties added as customer" : "parties added as supplier");
}
const entries = { customer: [], supplier: [] };
const entry = (side, party, amount, kind, d, order, more) => {
  if (amount) entries[side].push({ d, order, row: { [`${side}_id`]: party[side], entry_date: d, kind, amount, user_id: USER, at: at(d), payment_id: null, ...(side === "customer" ? { bill_id: null, credit_note_id: null } : { purchase_id: null, purchase_return_id: null }), ...more } });
};

// ---------------------------------------------------------------- bills and purchases

const lineRows = group(rows.filter((r) => r.type !== "CN"), (r) => r.svno);
const linesOf = (m) => (lineRows.get(m.svno) ?? []).flatMap((r) => {
  const it = items.get(r.icode);
  if (!(r.qty > 0)) { count("lines without a count, left out"); return []; }
  if (!it) throw new Error(`Bill ${m.svno} has an unknown item ${r.icode}`);
  return [{ it, qty: qty3(r.qty), rate: unitRate(it, r.rate), amount: paise(r.amt) }];
});
const inOrder = (type) => heads.filter((m) => m.type === type).map((m) => ({ ...m, d: day(m.bdate) })).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.svno - b.svno));
const remarks = (m) => text([text(m.delv).replace(/^\W+$/, ""), text(m.tpt_grdate) && `Loaded by ${text(m.tpt_grdate)}`].filter(Boolean).join(". "), 300);
const sold = [], bought = [];

const bills = [], seq = { bill: 0 };
function addBill({ key, number, party, d, when, lines, tax = 0, taxOn = null, total, note, m, own = {} }) {
  const bill = id("bill", key), taxable = sum(lines, (l) => l.amount), weights = lines.map((l) => (taxOn ? (l.it === taxOn ? l.amount : 0) : l.amount)), base = sum(weights);
  const c = split(Math.ceil(tax / 2), weights), s = split(tax - Math.ceil(tax / 2), weights), bp = rateOf(base, tax);
  const b = { key, d, party, total, left: total, bill };
  bills.push({ d, when, order: m?.svno ?? own.order ?? 0, row: {
    id: bill, request_id: bill, number, fy: "old", bill_date: d, created_at: when, created_by: USER, customer_id: party.customer, customer_name: party.name, customer_phone: party.phone, customer_address: party.address,
    place_state: state, inter_state: false, gross: taxable, line_discount: 0, bill_discount: 0, taxable, cgst: sum(c), sgst: sum(s), igst: 0, round_off: total - taxable - tax, total, paid: 0, credit: total, discount_bp: 0,
    note, gst_mode: tax ? "amount" : "none", driver_name: text(m?.tpt_name, 120), driver_phone: /\d{10}/.exec(m?.tpt_grno ?? "")?.[0] ?? "", vehicle_number: text(m?.tpt_no, 40),
  } });
  lines.forEach((l, i) => {
    const line = id("bill-line", key, i + 1), [length, width] = l.it.size ? l.it.size.slice(1) : [null, null];
    T.bill_items.push({
      id: line, bill_id: bill, line_no: i + 1, product_id: l.it.product, stock_item_id: l.it.stock, stock_qty: l.it.charge ? 0 : l.qty, cut: false, name: l.it.name, hsn: "", unit: l.it.size ? "sqft" : "each", word: l.it.word, uqc: l.it.uqc,
      dim_unit: l.it.size?.[0] ?? null, length, width, qty: l.qty, rate: l.rate, list_rate: l.rate, gross: l.amount, discount: 0, bill_discount: 0, taxable: l.amount, gst_bp: weights[i] ? bp : 0, cgst: c[i], sgst: s[i], igst: 0, cost: l.it.cost ?? null,
    });
    sold.push({ line, doc: b, party: party.code, item: l.it, d, no: number, left: l.qty, rate: l.rate });
    move(l.it, -l.qty, "sale", when, m?.svno ?? 0, { bill_id: bill });
  });
  entry("customer", party, total, "bill", d, m?.svno ?? own.order ?? 0, { bill_id: bill, at: when });
  return b;
}
const purchases = [];
function addPurchase({ key, number, party, d, when, lines, tax = 0, total, note, m }) {
  const purchase = id("purchase", key), parts = lines.map((l) => { const cost = Math.round(l.amount / l.qty); return { ...l, cost, taxable: Math.round(cost * l.qty) }; });
  const taxable = sum(parts, (l) => l.taxable), b = { key, d, party, total, left: total, purchase };
  purchases.push({ d, order: m?.svno ?? 0, row: {
    id: purchase, request_id: purchase, number, fy: "old", supplier_id: party.supplier, supplier_bill_no: text(m?.billno, 40), received_on: d, note, created_at: when, created_by: USER,
    gst_mode: tax ? "amount" : "none", gst_bp: tax ? Math.min(10_000, rateOf(taxable, tax)) : 0, taxable, gst: tax, round_off: total - taxable - tax, total,
  } });
  parts.forEach((l, i) => {
    const line = id("purchase-line", key, i + 1);
    T.purchase_items.push({ id: line, purchase_id: purchase, line_no: i + 1, stock_item_id: l.it.stock, qty: l.qty, cost: l.cost });
    bought.push({ line, doc: b, party: party.code, item: l.it, d, no: number, left: l.qty, rate: l.rate });
    move(l.it, l.qty, "goods_in", when, m?.svno ?? 0, { purchase_id: purchase });
    if (l.cost && !l.it.charge) l.it.cost = l.cost;
  });
  entry("supplier", party, total, "purchase", d, m?.svno ?? 0, { purchase_id: purchase, at: when });
  return b;
}

// Purchases and bills by day, so a bill keeps the cost its items had then
const docs = [...inOrder("P"), ...inOrder("S")].sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.svno - b.svno));
for (const m of docs) {
  const lines = linesOf(m), party = parties.get(m.acode), tax = paise(m.damt1), freight = paise(m.freight), total = paise(m.namt), when = at(m.d, m.form_no);
  const gap = paise(m.gamt) - sum(lines, (l) => l.amount);
  let note = remarks(m);
  if (freight) lines.push({ it: FREIGHT, qty: 1, rate: freight, amount: freight });
  // Lines are kept to the paisa and the total to the rupee. More than that is a line the old software lost
  if (Math.abs(gap) > 200) {
    if (gap < 0) throw new Error(`Bill ${m.svno}: the lines are more than the total`);
    lines.push({ it: MISSING, qty: 1, rate: gap, amount: gap });
    count("bills whose lines did not add up, with the difference as a line");
  }
  if (!lines.length) throw new Error(`Bill ${m.svno} has no lines`);
  if (m.type === "S") {
    for (const l of lines) if (!l.it.charge && l.rate) l.it.rate = l.rate;
    // GST of exactly 18% of the freight is the freight's
    addBill({ key: m.svno, number: `OLD/${m.bno}`, party, d: m.d, when, lines, tax, taxOn: freight && Math.abs(tax - freight * 0.18) < 100 ? FREIGHT : null, total, note, m });
  } else {
    note = text([note, text(m.tpt_name) && `Driver ${text(m.tpt_name)}`, text(m.tpt_no)].filter(Boolean).join(", "), 300);
    addPurchase({ key: m.svno, number: `P/OLD/${m.bno}`, party, d: m.d, when, lines, tax, total, note, m });
  }
}

// ---------------------------------------------------------------- door bills, as one amount for each party

const doorBills = group(inOrder("SD"), (m) => m.acode);
for (const [code, list] of doorBills) {
  const party = parties.get(code), total = sum(list, (m) => paise(m.namt)), d = list.at(-1).d;
  const nos = list.map((m) => m.bno).join(", "), short = nos.length > 190 ? `${nos.slice(0, nos.lastIndexOf(",", 190))} and more` : nos;
  addBill({
    key: `doors-${code}`, number: `OLD/DOORS/${code}`, party, d, when: at(d, "23:59"), lines: [{ it: DOORS, qty: 1, rate: total, amount: total }], total,
    note: text(`${list.length} door bills from the old software in one amount, ${day(list[0].bdate)} to ${d}. Numbers ${short}`, 300), own: { order: 1e9 },
  });
}
count("door bills carried as one amount for each party", sum([...doorBills.values()], (l) => l.length));
// Materials used for the doors leave the stock, as they did in the old software. So do the few kept items that were on a door bill
const used = new Map();
for (const r of rows) if ((r.type === "CN" || r.type === "SD") && items.has(r.icode)) used.set(r.icode, (used.get(r.icode) ?? 0) + (r.qty ?? 0));
for (const [code, n] of used) move(items.get(code), -n, "correction", at(LAST, "23:59"), 1e9, { reason: `Used or sold on door bills, ${FIRST} to ${LAST} (old software)` });

// ---------------------------------------------------------------- returns

/**
 * The app ties a return to its bill, the old software did not. Looks for the same party's bill with the same item: the one named in the
 * remark first, then the same rate, then the latest. Goods sold before the file starts have no bill, so they get a stand-in dated the day
 * before, and the party's opening balance and the opening stock are changed by the same, which leaves both as they were.
 */
function returns(type, from, side) {
  const pool = group(from, (l) => `${l.party}:${l.item.code}`), standIns = new Map(), made = [];
  for (const m of inOrder(type)) {
    const lines = linesOf(m), total = paise(m.namt), tax = paise(m.damt1), named = new Set((`${m.delv ?? ""} ${m.billno ?? ""}`.match(/(?<!\d)\d{1,4}(?!\d)/g) ?? []).map((n) => `${type === "SR" ? "" : "P/"}OLD/${n}`));
    const parts = new Map();
    const give = (doc, line, l, qty, amount) => {
      const list = parts.get(doc) ?? parts.set(doc, []).get(doc), same = list.find((x) => x.line === line);
      if (same) (same.qty = qty3(same.qty + qty), (same.amount += amount));
      else list.push({ line, it: l.it, qty, amount });
    };
    for (const l of lines) {
      let need = l.qty, money = l.amount;
      const found = (pool.get(`${m.acode}:${l.it.code}`) ?? []).filter((x) => x.left > 0 && x.d <= m.d)
        .sort((a, b) => named.has(b.no) - named.has(a.no) || (b.rate === l.rate) - (a.rate === l.rate) || (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
      for (const x of found) {
        if (need <= 0) break;
        const q = Math.min(need, x.left), amount = q === need ? money : Math.round((money * q) / need);
        // A return is never worth more than its bill
        if (Math.ceil((amount + tax) / 100) * 100 + 100 > x.doc.left) continue;
        give(x.doc, x.line, l, q, amount);
        x.left = qty3(x.left - q);
        x.doc.left -= amount;
        need = qty3(need - q);
        money -= amount;
        count(`${type} lines matched to a bill`);
      }
      if (need > 0) {
        const s = standIns.get(m.acode) ?? standIns.set(m.acode, { party: parties.get(m.acode), lines: [], total: 0, tax: 0 }).get(m.acode);
        const line = id(type === "SR" ? "bill-line" : "purchase-line", `before-${m.acode}`, s.lines.length + 1);
        s.lines.push({ it: l.it, qty: need, rate: l.rate, amount: money });
        give(s, line, l, need, money);
        count(`${type} lines from before the file, on a stand-in`);
      }
    }
    const list = [...parts], amounts = list.map(([, p]) => sum(p, (x) => x.amount)), taxes = split(tax, amounts);
    let left = total;
    list.forEach(([doc, p], i) => {
      const goods = amounts[i], t = i === list.length - 1 ? left : Math.round((goods + taxes[i]) / 100) * 100;
      left -= t;
      if (doc.lines) (doc.total += t, (doc.tax += taxes[i]));
      made.push({ m, doc, n: i, p, goods, tax: taxes[i], total: t, sold: doc });
    });
  }
  // The stand-ins first, so what refers to them exists
  for (const [code, s] of standIns) {
    const note = "Goods from before the old software's file starts, which came back later. Their amount is taken out of the opening balance", more = { key: `before-${code}`, party: s.party, d: BEFORE, when: at(BEFORE, "10:00"), lines: s.lines, tax: s.tax, total: s.total, note };
    for (const l of s.lines) l.it.opening = qty3(l.it.opening + (type === "SR" ? l.qty : -l.qty));
    if (type === "SR") (s.bill = addBill({ ...more, number: `OLD/BEFORE/${code}` }).bill, (s.party.before += s.total));
    else {
      // addPurchase works the rate out of the amount, so keep the last real cost
      const costs = s.lines.map((l) => l.it.cost);
      s.purchase = addPurchase({ ...more, number: `P/OLD/BEFORE/${code}` }).purchase;
      s.lines.forEach((l, i) => { l.it.cost = costs[i]; });
      s.party.boughtBefore += s.total;
    }
  }
  const list = [];
  for (const { m, doc, n, p, goods, tax, total } of made) {
    const party = parties.get(m.acode), key = `${m.svno}-${n + 1}`, note = id(type, key), when = at(m.d, m.form_no), suffix = n ? `-${n + 1}` : "", gst = split(tax, p.map((x) => x.amount));
    const head = { id: note, request_id: note, number: `${type === "SR" ? "CN" : "PR"}/OLD/${m.bno}${suffix}`, fy: "old", seq: list.length + 1, reason: remarks(m).slice(0, 200), settle: "balance", taxable: goods, round_off: total - goods - tax, total, created_at: when, created_by: USER };
    if (type === "SR") {
      if (tax) throw new Error("A sale return with GST is not handled");
      list.push({ ...head, note_date: m.d, bill_id: doc.bill, customer_id: party.customer, cgst: 0, sgst: 0, igst: 0 });
      p.forEach((x, i) => T.credit_note_items.push({ id: id(type, key, i), credit_note_id: note, bill_item_id: x.line, qty: x.qty, restock: true, taxable: x.amount, cgst: 0, sgst: 0, igst: 0 }));
      entry(side, party, -total, "credit_note", m.d, m.svno, { bill_id: doc.bill, credit_note_id: note, at: when });
    } else {
      list.push({ ...head, return_date: m.d, purchase_id: doc.purchase, supplier_id: party.supplier, gst: tax });
      p.forEach((x, i) => T.purchase_return_items.push({ id: id(type, key, i), purchase_return_id: note, purchase_item_id: x.line, qty: x.qty, taxable: x.amount, gst: gst[i] }));
      entry(side, party, -total, "purchase_return", m.d, m.svno, { purchase_id: doc.purchase, purchase_return_id: note, at: when });
    }
    for (const x of p) move(x.it, type === "SR" ? x.qty : -x.qty, type === "SR" ? "return" : "purchase_return", when, m.svno, type === "SR" ? { bill_id: doc.bill, credit_note_id: note } : { purchase_id: doc.purchase, purchase_return_id: note });
  }
  return list;
}
T.credit_notes = returns("SR", sold, "customer");
T.purchase_returns = returns("PR", bought, "supplier");

// ---------------------------------------------------------------- money

/** Said in the narration. A name alone is who brought it, taken as cash. The narration itself is kept as the note */
function methodOf(narr) {
  const s = narr.toUpperCase();
  if (/RTGS|NEFT|IMPS/.test(s)) return "bank";
  if (/^G\s?P(AY)?\b|\bG\s?PAY\b|\bUPI\b|PHONE ?PE|PAYTM/.test(s)) return "upi";
  if (/^(CH|CHQ|CHEQUE)\b/.test(s)) return "cheque";
  return "cash";
}
for (const v of vouchers.filter((v) => v.type === "CR" || v.type === "CP").sort((a, b) => a.svno - b.svno)) {
  const party = parties.get(v.acode1), d = day(v.bdate), amount = paise(v.amt), note = text(v.narr), isIn = v.type === "CR", side = !isIn && party.supplier ? "supplier" : "customer", method = methodOf(note), pay = id("payment", v.svno);
  if (!(amount > 0)) throw new Error(`Payment ${v.svno} has no amount`);
  count(`payments by ${method}${method === "cash" && !/CASH/i.test(note) ? ", guessed" : ""}`);
  if (/^(FREIGHT|DIFF|DIFFERENCE)/i.test(note)) count("payments that are really freight or a difference");
  T.payments.push({
    id: pay, request_id: pay, line_no: 0, number: `${isIn ? "R" : "PV"}/OLD/${v.svno}`, direction: isIn ? "in" : "out", customer_id: side === "customer" ? party.customer : null, supplier_id: side === "supplier" ? party.supplier : null,
    amount, method, paid_on: d, note, at_sale: false, created_at: at(d), created_by: USER,
  });
  entry(side, party, side === "supplier" || isIn ? -amount : amount, isIn ? "payment_in" : "payment_out", d, v.svno, { payment_id: pay });
}

// ---------------------------------------------------------------- opening balances and stock

for (const p of parties.values()) {
  // What they owe goes on the customer's side, what the shop owes on the supplier's, when the party has that side
  const side = p.opening > 0 ? (p.customer ? "customer" : "supplier") : p.supplier ? "supplier" : "customer";
  const own = { customer: side === "customer" ? p.opening : 0, supplier: side === "supplier" ? -p.opening : 0 };
  if (p.customer) entry("customer", p, own.customer - p.before, "opening", BEFORE, -1);
  if (p.supplier) entry("supplier", p, own.supplier - p.boughtBefore, "opening", BEFORE, -1);
}
for (const it of items.values()) {
  move(it, it.opening, "opening", at(BEFORE, "09:00"), -1);
  if (it.charge) continue;
  Object.assign(it.row, { rate: it.rate, last_cost: it.cost });
  if (!it.rate) count("items without a price, never sold in the file");
}

const ordered = (list) => list.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.order - b.order)).map((x) => x.row);
T.bills = ordered(bills).map((b) => ({ ...b, seq: ++seq.bill }));
T.purchases = ordered(purchases).map((b, i) => ({ ...b, seq: i + 1 }));
T.customer_entries = ordered(entries.customer);
T.supplier_entries = ordered(entries.supplier);
T.stock_movements = moves.map((m) => ({ ...m, t: Date.parse(m.when) })).sort((a, b) => a.t - b.t || a.order - b.order).map((m) => m.row);

// ---------------------------------------------------------------- what must be true afterwards, straight from the old tables

const SIGN = { S: 1, SD: 1, PR: 1, CP: 1, SR: -1, P: -1, CR: -1 };
const expect = {
  first: FIRST, last: LAST,
  /** What each party owes, less what the shop owes them */
  owed: [...parties.values()].map((p) => ({ customer: p.customer, supplier: p.supplier, amount: p.opening + sum(byParty.get(p.code) ?? [], (v) => SIGN[v.type] * paise(v.amt)) })),
  stock: (() => {
    const q = new Map(table("item").map((r) => [r.icode, r.opqty ?? 0]));
    for (const r of rows) q.set(r.icode, (q.get(r.icode) ?? 0) + (r.ri === "R" ? 1 : -1) * (r.qty ?? 0));
    return [...items.values()].filter((i) => !i.charge).map((i) => ({ item: i.stock, qty: qty3(q.get(i.code)) }));
  })(),
  bills: { count: inOrder("S").length, total: sum(inOrder("S"), (m) => paise(m.namt)) },
  doors: { count: doorBills.size, total: sum(inOrder("SD"), (m) => paise(m.namt)) },
  purchases: { count: inOrder("P").length, total: sum(inOrder("P"), (m) => paise(m.namt)) },
  saleReturns: { count: inOrder("SR").length, total: sum(inOrder("SR"), (m) => paise(m.namt)) },
  purchaseReturns: { count: inOrder("PR").length, total: sum(inOrder("PR"), (m) => paise(m.namt)) },
  received: { count: vouchers.filter((v) => v.type === "CR").length, total: sum(vouchers.filter((v) => v.type === "CR"), (v) => paise(v.amt)) },
  paid: { count: vouchers.filter((v) => v.type === "CP").length, total: sum(vouchers.filter((v) => v.type === "CP"), (v) => paise(v.amt)) },
};
fs.writeFileSync(out, gzipSync(JSON.stringify({ shop, user: USER, tables: T, expect })), { mode: 0o600 });
console.log(Object.fromEntries(Object.entries(T).map(([k, v]) => [k, v.length])), notes, { ...expect, owed: expect.owed.length, stock: expect.stock.length });
