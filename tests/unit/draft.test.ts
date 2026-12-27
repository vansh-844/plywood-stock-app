import { describe, expect, it } from "vitest";
import { emptyDraft, newLine, readDiscount, sheetsFor, workOut, type Draft, type DraftItem } from "@/lib/draft";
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
    const w = workOut(draft({ lines: [sheet("1.5"), sheet("", {}), sheet("1", { rate: "x" }), sheet("1", { discount: "99999" }), sheet("1")] }), items, false);
    expect(w.lines.map((l) => l.problem)).toEqual(["Use a whole number", "Enter how many", "Check the price", "The discount is more than the amount", ""]);
    expect(w.ready).toBe(false);
    expect(w.bill?.gross).toBe(3_520_00);
  });
  it("counts the same size on two lines together against the stock", () => {
    const w = workOut(draft({ lines: [sheet("3"), sheet("3")] }), items, false);
    expect(w.lines.map((l) => l.short)).toEqual(["", "Only 5 sheets in stock"]);
  });
  it("reads a discount in rupees or percent", () => {
    expect(readDiscount("", false, 100)).toBe(0);
    expect(readDiscount("2.5", true, 100_000)).toBe(2_500);
    expect(readDiscount("100.01", true, 100_000)).toBeNull();
    expect(readDiscount("12", false, 1_199)).toBeNull();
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
    expect(workOut(draft(one), items, false).chosen).toBe(false);
  });
});

it("a database away from this computer is always reached over a checked connection", () => {
  expect(pgConfig("postgres://a:b@localhost:5432/x").ssl).toBeUndefined();
  expect(pgConfig("postgres://a:b@pooler.example.com:6543/x").ssl).toMatchObject({ rejectUnauthorized: true });
});
