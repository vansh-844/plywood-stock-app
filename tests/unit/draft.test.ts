import { describe, expect, it } from "vitest";
import { emptyDraft, hadDiscount, newLine, readDraft, readGst, sheetsFor, toBill, workOut, type Draft, type DraftItem } from "@/lib/draft";
import { pgConfig } from "@/lib/pg-config";

const ply: DraftItem = { id: "p", name: "Ply", unit: "sqft", dimUnit: "ft", word: "sheet", allowFraction: false, rate: 11000, gstBp: 1800, sizes: [{ id: "s", length: 8, width: 4, qty: 5 }] };
const nails: DraftItem = { id: "n", name: "Nails", unit: "each", dimUnit: null, word: "kg", allowFraction: true, rate: 9500, gstBp: 1800, sizes: [{ id: "k", length: null, width: null, qty: 20 }] };
const items = new Map([["p", ply], ["n", nails]]);
const draft = (more: Partial<Draft>): Draft => ({ ...emptyDraft("r"), ...more });
const sheet = (qty: string, more = {}) => ({ ...newLine(qty, ply, ply.sizes[0], qty), ...more });

describe("a bill while it is typed", () => {
  it("adds up like the server", () => {
    const w = workOut(draft({ lines: [sheet("6"), newLine("b", nails, nails.sizes[0], "1.5")] }), items, false);
    expect(w.lines.map((l) => l.net)).toEqual([21_120_00, 142_50]);
    expect(w.bill?.total).toBe(25_090_00); // 21,262.50 + 18% = 25,089.75
  });
  it("names what is wrong and does not count that line", () => {
    const w = workOut(draft({ lines: [sheet("1.5"), sheet("", {}), sheet("1", { rate: "x" }), sheet("1")] }), items, false);
    expect(w.lines.map((l) => l.problem)).toEqual(["Use a whole number", "Enter how many", "Check the price", ""]);
    expect(w.ready).toBe(false);
    expect(w.bill?.gross).toBe(3_520_00);
  });
  it("counts the same size on two lines together against the stock", () => {
    const w = workOut(draft({ lines: [sheet("3"), sheet("3")] }), items, false);
    expect(w.lines.map((l) => l.short)).toEqual(["", "Only 5 sheets in stock"]);
  });
  it("reads GST as a rate or an amount, or leaves it out", () => {
    expect(readGst({ mode: "percent", text: "2.5%" }, 100)).toEqual({ gst: { mode: "percent", value: 250 }, problem: "" });
    expect(readGst({ mode: "percent", text: "41" }, 100).problem).toMatch(/at most 40%/);
    expect(readGst({ mode: "amount", text: "2" }, 199).problem).toMatch(/more than the goods/);
    expect(readGst({ mode: "amount", text: "" }, 199).problem).toBe("Enter the GST amount");
    const go = (mode: "item" | "percent" | "amount" | "none", text = "") => workOut(draft({ lines: [sheet("1")], gst: { mode, text } }), items, false); // 3,520
    expect([go("item"), go("percent", "5"), go("amount", "100.50"), go("none")].map((w) => w.bill?.total)).toEqual([4_154_00, 3_696_00, 3_621_00, 3_520_00]);
    expect(go("amount", "")).toMatchObject({ ready: false, gstProblem: "Enter the GST amount" });
  });
  it("takes off what the customer paid straight to a supplier", () => {
    const one = { saleType: "retail" as const, walkIn: true, lines: [sheet("1")] }, sup = (amount: string, id: string | null = "v") => ({ id, text: "Verma", amount, note: "" });
    const go = (d: Draft) => ({ d, w: workOut(d, items, false) }), all = go(draft({ ...one, supplier: sup("") })); // 4,154
    expect(all.w).toMatchObject({ toSupplier: 4_154_00, pays: [], credit: 0, payProblem: "" });
    expect(toBill(all.d, all.w, null)).toMatchObject({ payments: [], supplierPaid: { supplierId: "v", amount: 4_154_00 } });
    expect(go(draft({ ...one, supplier: sup("4000") })).w).toMatchObject({ toSupplier: 4_000_00, pays: [{ method: "cash", amount: 154_00 }], credit: 0, payProblem: "" });
    expect(go(draft({ ...one, walkIn: false, customerId: "c", supplier: sup("4000") })).w).toMatchObject({ pays: [], credit: 154_00, payProblem: "" });
    expect(["5000", "x", "0"].map((a) => go(draft({ ...one, supplier: sup(a) })).w.payProblem)).toEqual(["This is more than the bill", "Enter the amount the supplier got", "Enter the amount the supplier got"]);
    expect(go(draft({ ...one, supplier: sup("5000") })).w.change).toBe(0); // nothing came into the drawer
    expect(go(draft({ ...one, supplier: sup("", null) })).w.payProblem).toBe("Choose the supplier from the list");
  });
  it("opens a bill held from when discounts were given, without the discount", () => {
    const old = { requestId: "x", lines: [{ ...sheet("1"), discount: "10", pct: true }], discount: "", pct: false, pay: [], customerId: "c" };
    expect(hadDiscount(old)).toBe(true);
    expect(hadDiscount({ ...old, lines: [{ ...sheet("1"), discount: "", pct: false }] })).toBe(false);
    const d = readDraft(old, "new");
    expect(d).toMatchObject({ requestId: "x", customerId: "c", saleType: null, gst: { mode: "item" } });
    expect(JSON.stringify(d)).not.toContain("discount");
  });
  it("adds freight and one other charge, and sends both", () => {
    const go = (more: Partial<Draft>) => { const d = draft({ lines: [sheet("1")], ...more }); return [d, workOut(d, items, false)] as const; }; // 4,153.60
    const [d, w] = go({ freight: "250.50", other: { amount: "1,00", what: "Loading" } });
    expect(w).toMatchObject({ freight: 250_50, other: 100_00, chargeProblem: "", ready: true, bill: { charges: 350_50, total: 4_504_00, roundOff: -10 } });
    expect(toBill(d, w, null)).toMatchObject({ freight: 250_50, other: { amount: 100_00, what: "Loading" } });
    // "The rest" and the change count it too
    expect(go({ freight: "100", pay: [{ method: "upi", amount: "", note: "" }] })[1]).toMatchObject({ paid: 4_254_00, credit: 0 });
    expect(go({ freight: "100", pay: [{ method: "cash", amount: "4300", note: "" }] })[1]).toMatchObject({ change: 46_00 });
    const [none, x] = go({ freight: " ", other: { amount: "0", what: "Left over" } });
    expect(x).toMatchObject({ freight: 0, other: 0, ready: true, bill: { total: 4_154_00 } });
    expect(toBill(none, x, null)).toMatchObject({ freight: 0, other: { amount: 0, what: "" } });
  });
  it("names what is wrong with a charge, and is not ready until it is right", () => {
    const go = (more: Partial<Draft>) => workOut(draft({ lines: [sheet("1")], ...more }), items, false);
    for (const freight of ["abc", "-5", "1.234", "."]) expect(go({ freight }), freight).toMatchObject({ ready: false, chargeProblem: "Check the freight or other charge", bill: { total: 4_154_00 } });
    expect(go({ other: { amount: "x", what: "Loading" } }).chargeProblem).toBe("Check the freight or other charge");
    for (const what of ["", "  "]) expect(go({ other: { amount: "50", what } })).toMatchObject({ ready: false, chargeProblem: "Write what the other charge is for" });
    expect(go({ other: { amount: "", what: "Loading" } })).toMatchObject({ ready: true, chargeProblem: "" });
  });
  it("opens a bill held from before there was freight", () => {
    const { freight, other, ...old } = draft({ saleType: "wholesale", lines: [sheet("1")] });
    expect([freight, other]).toEqual(["", { amount: "", what: "" }]);
    const d = readDraft(JSON.parse(JSON.stringify(old)), "new"), w = workOut(d, items, false);
    expect(d).toMatchObject({ requestId: "r", freight: "", other: { amount: "", what: "" } });
    expect(w).toMatchObject({ ready: true, freight: 0, other: 0, bill: { total: 4_154_00 } });
    expect(toBill(d, w, null)).toMatchObject({ freight: 0, other: { amount: 0, what: "" } });
    const kept = draft({ freight: "20", other: { amount: "5", what: "Loading" } });
    expect(readDraft(JSON.parse(JSON.stringify(kept)), "new")).toMatchObject({ freight: "20", other: { amount: "5", what: "Loading" } });
  });
  it("sends the kind of sale, the date and the delivery", () => {
    const d = draft({ saleType: "wholesale", date: "", lines: [sheet("1")], delivery: { date: "", at: "Site", driverId: null, vehicle: "" } });
    expect(toBill(d, workOut(d, items, false), null)).toMatchObject({ saleType: "wholesale", billDate: null, gst: { mode: "item", value: 0 }, delivery: { date: null, at: "Site" } });
  });
  it("works out full sheets for a cut size, either way round", () => {
    const from = { length: 8, width: 4 };
    expect(sheetsFor(from, 4, 2.5, 4)).toBe(2);
    expect(sheetsFor(from, 2, 4, 9)).toBe(3);
    expect(sheetsFor(from, 9, 1, 1)).toBe(0);
    expect(workOut(draft({ lines: [sheet("1", { cut: true, length: "9", width: "1" })] }), items, false).lines[0].problem).toBe("This is larger than a 8×4 ft sheet");
  });
  it("takes an empty amount as the rest, gives change only from cash, and leaves the rest on credit", () => {
    const one = { lines: [sheet("1")] }; // 4,154
    const pay = (method: "cash" | "upi", amount = "") => ({ method, amount, note: "" });
    expect(workOut(draft({ ...one, pay: [pay("upi", "1000"), pay("cash")] }), items, false)).toMatchObject({ pays: [{ amount: 1_000_00 }, { amount: 3_154_00 }], credit: 0, change: 0 });
    expect(workOut(draft({ ...one, pay: [pay("cash", "5000")] }), items, false)).toMatchObject({ paid: 4_154_00, change: 846_00, payProblem: "" });
    expect(workOut(draft({ ...one, pay: [pay("upi", "5000")] }), items, false).payProblem).toBe("This is more than the bill");
    expect(workOut(draft({ ...one, pay: [pay("cash", "154")] }), items, false).credit).toBe(4_000_00);
    expect(workOut(draft(one), items, false)).toMatchObject({ pays: [], paid: 0, credit: 4_154_00, payProblem: "" }); // credit, without choosing anything
  });
  it("makes a walk-in pay in full, in cash unless something else is chosen", () => {
    const walk = { lines: [sheet("1")], saleType: "retail" as const, walkIn: true };
    expect(workOut(draft(walk), items, false)).toMatchObject({ pays: [{ method: "cash", amount: 4_154_00 }], credit: 0, payProblem: "" });
    expect(workOut(draft({ ...walk, pay: [{ method: "upi", amount: "4000", note: "" }] }), items, false).payProblem).toBe("A walk-in pays in full. Take ₹154 more, or choose a saved customer");
  });
  it("opens a bill held before walk-ins were chosen by name", () => {
    const { walkIn, ...old } = draft({ saleType: "retail" });
    expect(walkIn).toBe(false);
    expect(readDraft({ ...old, onCredit: true }, "new")).toMatchObject({ walkIn: true });
    expect(readDraft({ ...old, onCredit: true }, "new")).not.toHaveProperty("onCredit");
    expect(readDraft({ ...old, customerId: "c" }, "new").walkIn).toBe(false);
    expect(readDraft({ ...old, saleType: "wholesale" }, "new").walkIn).toBe(false);
    expect(readDraft(draft({ saleType: "retail" }), "new").walkIn).toBe(false); // today's bills say it themselves
  });
});

it("a database away from this computer is always reached over a checked connection", () => {
  expect(pgConfig("postgres://a:b@localhost:5432/x").ssl).toBeUndefined();
  expect(pgConfig("postgres://a:b@pooler.example.com:6543/x").ssl).toMatchObject({ rejectUnauthorized: true });
});
