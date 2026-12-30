import { describe, expect, it } from "vitest";
import { calcBill, calcPurchase, lineGross, rateOf, returnShare, split, sqft, type LineInput } from "@/lib/bill-math";
import { addDays, daysBetween, fyOf, dayOf, isDay } from "@/lib/dates";
import { overLimit } from "@/lib/block";
import { ageDues, dueNow, dueText } from "@/lib/dues";
import { gstinProblem } from "@/lib/gst";
import { inr, parseQty, parseRupees, rupees } from "@/lib/money";
import { find, findPeople } from "@/lib/search";
import { amountInWords } from "@/lib/words";

const line = (o: Partial<LineInput> = {}): LineInput => ({
  unit: "sqft", dimUnit: "ft", length: 8, width: 4, qty: 1, rate: 11000, listRate: o.rate ?? 11000, discount: 0, gstBp: 1800, ...o,
});
const each = (o: Partial<LineInput> = {}) => line({ unit: "each", dimUnit: null, length: null, width: null, ...o });

describe("money text", () => {
  it("reads and shows rupees exactly", () => {
    expect(parseRupees("1,200.50")).toBe(120050);
    expect(parseRupees("₹ 0.07")).toBe(7);
    expect(parseRupees("19.99")).toBe(1999);
    for (const bad of ["", "abc", "1.234", "-5", "1e5", "."]) expect(parseRupees(bad)).toBeNull();
    expect(inr(12345678)).toBe("₹1,23,456.78");
    expect(inr(-5000)).toBe("-₹50");
    expect(rupees(100, true)).toBe("1.00");
    expect(parseQty("2.5")).toBe(2.5);
    expect(parseQty("2.5555")).toBeNull();
  });
  it("writes amounts in words", () => {
    expect(amountInWords(12345678)).toBe("Rupees One Lakh Twenty Three Thousand Four Hundred Fifty Six and Seventy Eight Paise Only");
    expect(amountInWords(2_00_00_000_00)).toBe("Rupees Two Crore Only");
    expect(amountInWords(0)).toBe("Rupees Zero Only");
  });
});

describe("bill totals", () => {
  it("prices feet, inches and pieces", () => {
    expect(lineGross(line({ qty: 6 }), 11000)).toBe(6 * 32 * 11000);
    // 84 x 36 inches is 21 sq ft
    expect(lineGross(line({ dimUnit: "in", length: 84, width: 36, qty: 2 }), 14500)).toBe(2 * 21 * 14500);
    expect(lineGross(each({ qty: 12 }), 4500)).toBe(54000);
    expect(lineGross(each({ qty: 0.75 }), 9999)).toBe(7499); // 7499.25
    expect(lineGross(line({ dimUnit: "in", length: 81, width: 33 }), 10000)).toBe(185625); // 18.5625 sq ft
    expect(sqft({ dimUnit: "in", length: 81, width: 33, qty: 2 })).toBe(37.125);
  });

  it("matches the example on the agreed screens", () => {
    // 6 BWP 18 mm, 4 MR 12 mm, 2 flush doors, 12 hinges, 686 off, 18% GST
    const b = calcBill({
      lines: [line({ qty: 6 }), line({ qty: 4, rate: 6200 }), line({ dimUnit: "in", length: 84, width: 36, qty: 2, rate: 14500 }), each({ qty: 12, rate: 4500 })],
      billDiscount: 68600, interState: false,
    });
    expect(b.gross).toBe(35686_00);
    expect(b.taxable).toBe(35000_00);
    expect(b.cgst).toBe(3150_00);
    expect(b.sgst).toBe(3150_00);
    expect(b.total).toBe(41300_00);
  });

  it("keeps CGST equal to SGST, and uses only IGST across states", () => {
    const l = [each({ rate: 3333, qty: 1, gstBp: 500 })];
    const inside = calcBill({ lines: l, billDiscount: 0, interState: false });
    expect([inside.cgst, inside.sgst, inside.igst]).toEqual([83, 83, 0]);
    const outside = calcBill({ lines: l, billDiscount: 0, interState: true });
    expect([outside.cgst, outside.sgst, outside.igst]).toEqual([0, 0, 167]);
  });

  it("rounds only the total to a rupee, halves up", () => {
    const b = calcBill({ lines: [each({ rate: 10050, gstBp: 0 })], billDiscount: 0, interState: false });
    expect([b.total, b.roundOff]).toEqual([10100, 50]);
    const c = calcBill({ lines: [each({ rate: 10049, gstBp: 0 })], billDiscount: 0, interState: false });
    expect([c.total, c.roundOff]).toEqual([10000, -49]);
  });

  it("always adds up, whatever the numbers", () => {
    let s = 7;
    const r = (n: number) => (s = (s * 48271) % 2147483647) % n;
    for (let k = 0; k < 400; k++) {
      const lines = Array.from({ length: 1 + r(6) }, () => {
        const l = r(2) ? each({ rate: 1 + r(99999), qty: (1 + r(5000)) / 1000, gstBp: [0, 500, 1800, 4000][r(4)] })
          : line({ dimUnit: r(2) ? "in" : "ft", length: 1 + r(9000) / 100, width: 1 + r(5000) / 100, rate: 1 + r(20000), qty: 1 + r(30), gstBp: 1800 });
        return { ...l, discount: r(1 + lineGross(l, l.rate)) };
      });
      const net = lines.reduce((a, l) => a + lineGross(l, l.rate) - l.discount, 0);
      const b = calcBill({ lines, billDiscount: r(net + 1), interState: !!r(2) });
      const add = (f: (l: (typeof b.lines)[0]) => number) => b.lines.reduce((a, l) => a + f(l), 0);
      expect(add((l) => l.billDiscount)).toBe(b.billDiscount);
      expect(add((l) => l.taxable)).toBe(b.gross - b.lineDiscount - b.billDiscount);
      expect(b.taxable + b.cgst + b.sgst + b.igst + b.roundOff).toBe(b.total);
      expect(Math.abs(b.roundOff)).toBeLessThanOrEqual(50);
      expect(b.total % 100).toBe(0);
      expect(b.lines.every((l) => l.taxable >= 0 && Number.isSafeInteger(l.taxable))).toBe(true);
    }
  });

  it("counts a lowered rate as a discount, and a raised rate does not hide it", () => {
    expect(calcBill({ lines: [each({ rate: 9000, listRate: 10000 })], billDiscount: 0, interState: false }).discountBp).toBe(1000);
    const hidden = calcBill({ lines: [each({ rate: 5000, listRate: 10000 }), each({ rate: 15000, listRate: 10000 })], billDiscount: 0, interState: false });
    expect(hidden.discountBp).toBe(2000);
    expect(calcBill({ lines: [each({ rate: 10000 })], billDiscount: 501, interState: false }).discountBp).toBe(501);
  });

  it("refuses a discount bigger than the amount", () => {
    expect(() => calcBill({ lines: [each({ rate: 100, discount: 101 })], billDiscount: 0, interState: false })).toThrow();
    expect(() => calcBill({ lines: [each({ rate: 100 })], billDiscount: 101, interState: false })).toThrow();
  });

  it("spreads a typed GST amount over the lines without losing a paisa", () => {
    const lines = [each({ rate: 3333 }), each({ rate: 3333 }), each({ rate: 3334 })];
    const b = calcBill({ lines, billDiscount: 0, interState: false, gst: { mode: "amount", value: 1801 } });
    expect([b.cgst, b.sgst, b.igst, b.lines.reduce((a, l) => a + l.cgst + l.sgst, 0)]).toEqual([901, 900, 0, 1801]);
    expect(b.lines.map((l) => l.gstBp)).toEqual([1800, 1800, 1800]);
    expect(calcBill({ lines, billDiscount: 0, interState: true, gst: { mode: "amount", value: 1801 } }).igst).toBe(1801);
    expect(() => calcBill({ lines, billDiscount: 0, interState: false, gst: { mode: "amount", value: 10001 } })).toThrow();
    const none = calcBill({ lines, billDiscount: 0, interState: false, gst: { mode: "none", value: 0 } });
    expect([none.cgst, none.total, none.lines[0].gstBp]).toEqual([0, 10000, 0]);
    expect([rateOf(100000, 7000), rateOf(0, 0)]).toEqual([700, 0]);
  });
  it("adds freight and other charges after GST, inside the rounding", () => {
    const go = (rate: number, charges: number, more = {}) => calcBill({ lines: [each({ rate, qty: 10 })], billDiscount: 0, interState: false, charges, ...more });
    const plain = go(4500, 0), b = go(4500, 25_025);
    expect([plain.total, plain.charges, plain.roundOff]).toEqual([531_00, 0, 0]);
    expect([b.taxable, b.cgst, b.sgst, b.igst]).toEqual([450_00, 40_50, 40_50, 0]); // no GST on it
    expect([b.charges, b.total, b.roundOff]).toEqual([250_25, 781_00, -25]);
    expect(go(4500, 50).total).toBe(532_00); // halves go up
    expect(go(4500, 49).total).toBe(531_00);
    expect(b.discountBp).toBe(0); // a charge neither hides nor makes a lower price
    expect(calcBill({ lines: [each({ rate: 5000, listRate: 10000 })], billDiscount: 0, interState: false, charges: 1_000_00 }).discountBp).toBe(5000);
    expect(go(4500, 100, { interState: true })).toMatchObject({ igst: 81_00, total: 532_00 });
    expect(go(4500, 100, { gst: { mode: "none", value: 0 } }).total).toBe(451_00);
    expect(go(0, 200_00).total).toBe(200_00);
    expect(calcBill({ lines: [each()], billDiscount: 0, interState: false }).charges).toBe(0);
  });
  it("always adds up with charges too", () => {
    let s = 11;
    const r = (n: number) => (s = (s * 48271) % 2147483647) % n;
    for (let k = 0; k < 300; k++) {
      const charges = r(9_999_999), b = calcBill({ lines: Array.from({ length: 1 + r(4) }, () => each({ rate: r(99999), qty: 1 + r(50) })), billDiscount: 0, interState: !!r(2), charges });
      expect(b.taxable + b.cgst + b.sgst + b.igst + b.charges + b.roundOff).toBe(b.total);
      expect(b.charges).toBe(charges);
      expect(Math.abs(b.roundOff)).toBeLessThanOrEqual(50);
      expect(b.total % 100).toBe(0);
    }
  });
  it("adds up a purchase", () => {
    const p = calcPurchase([{ qty: 2.5, cost: 101 }, { qty: 1, cost: null }, { qty: 3, cost: 33333 }], { mode: "percent", value: 1800 });
    expect([p.lines.map((l) => l.taxable), p.taxable, p.gst, p.total]).toEqual([[253, 0, 99999], 100252, 18046, 118300]);
    expect(p.taxable + p.gst + p.roundOff).toBe(p.total);
  });

  it("splits without losing a paisa", () => {
    expect(split(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(split(5, [0, 0])).toEqual([0, 0]);
  });

  it("returns in parts add up to the whole", () => {
    let total = 0;
    for (let i = 0; i < 7; i++) total += returnShare(10000, 7, i, 1);
    expect(total).toBe(10000);
    expect(returnShare(9999, 2.5, 0, 2.5)).toBe(9999);
  });
});

describe("dates", () => {
  it("starts the financial year on 1 April, India time", () => {
    expect(fyOf("2027-03-31")).toBe("26-27");
    expect(fyOf("2027-04-01")).toBe("27-28");
    expect(fyOf("2099-12-01")).toBe("99-00");
    expect(dayOf(new Date("2027-03-31T18:29:59Z"))).toBe("2027-03-31");
    expect(dayOf(new Date("2027-03-31T18:30:00Z"))).toBe("2027-04-01");
    expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1);
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(isDay("2027-02-30")).toBe(false);
  });
});

describe("age of dues", () => {
  const now = "2026-12-27";
  it("clears the oldest first unless money is for a certain bill", () => {
    const base = [{ date: "2026-09-01", amount: 1000, billId: "a" }, { date: "2026-11-15", amount: 500, billId: "b" }, { date: "2026-12-20", amount: 300, billId: "c" }];
    const oldest = ageDues([...base, { date: "2026-12-21", amount: -1200, billId: null }], now);
    expect([oldest.b30, oldest.b60, oldest.b90, oldest.older, oldest.oldestDays]).toEqual([300, 300, 0, 0, 42]);
    const picked = ageDues([...base, { date: "2026-12-21", amount: -500, billId: "b" }], now);
    expect([picked.b30, picked.b60, picked.older]).toEqual([300, 0, 1000]);
  });
  it("uses what is left over on other dues, and handles an advance", () => {
    expect(ageDues([{ date: "2026-12-01", amount: 100, billId: "a" }, { date: "2026-12-02", amount: 100, billId: "b" }, { date: "2026-12-03", amount: -150, billId: "a" }], now).b30).toBe(50);
    expect(ageDues([{ date: "2026-12-01", amount: -500, billId: null }, { date: "2026-12-05", amount: 200, billId: "a" }], now).dues).toEqual([]);
  });
  it("brings back the old age when a cheque bounces", () => {
    const e = [{ date: "2026-09-01", amount: 1000, billId: "a" }, { date: "2026-12-01", amount: -1000, billId: null }];
    expect(ageDues(e, now).dues).toEqual([]);
    expect(ageDues([...e, { date: "2026-12-10", amount: 1000, billId: null, undo: true }], now).older).toBe(1000);
  });
  it("puts 30, 31, 60, 61, 90 and 91 days in the right group", () => {
    const at = (d: number) => ageDues([{ date: addDays(now, -d), amount: 1, billId: null }], now);
    expect([at(30).b30, at(31).b60, at(60).b60, at(61).b90, at(90).b90, at(91).older]).toEqual([1, 1, 1, 1, 1, 1]);
  });
});

describe("what is due now", () => {
  const now = "2026-12-30", due = (date: string, left = 100) => ({ date, billId: null, left });
  it("counts each due from its own date, with the party's own days", () => {
    expect(dueNow([due("2026-11-30"), due("2026-12-01"), due("2026-11-20", 50)], 30, now)).toEqual({ amount: 150, late: 10, next: "2026-12-31" });
    expect(dueNow([due(now)], 0, now)).toEqual({ amount: 100, late: 0, next: null });
    expect(dueNow([], 30, now)).toEqual({ amount: 0, late: 0, next: null });
    expect([0, 1, 2].map((late) => dueText({ amount: 1, late, next: null }))).toEqual(["due today", "1 day late", "2 days late"]);
  });
  it("a credit limit stops a bill only above it", () => {
    const c = { name: "R", balance: 5000, creditLimit: 10000 };
    expect(overLimit(c, 5000)).toBeNull();
    expect(overLimit(c, 5001)?.owes).toBe(10001);
    expect(overLimit({ ...c, balance: 10001 }, 0)?.text).toMatch(/owes ₹100.01/);
  });
});

describe("GST number", () => {
  it("catches a wrong letter", () => {
    expect(gstinProblem("27AAPFU0939F1ZV")).toBeNull();
    expect(gstinProblem("27AAPFU0939F1ZW")).toMatch(/looks wrong/);
    expect(gstinProblem("99AAPFU0939F1ZV")).toMatch(/state/);
    expect(gstinProblem("123")).toMatch(/15/);
  });
});

describe("search", () => {
  const items = ["BWP ply 18 mm Waterproof Century", "MR ply 18 mm Commercial", "BWP ply 12 mm", "Laminate 1 mm, 8×4", "SS hinge 4 inch"];
  const go = (q: string) => find(q, items, (x) => x);
  it("finds items the way people ask", () => {
    expect(go("18 ply")).toHaveLength(2);
    expect(go("18mm waterproof")).toEqual([items[0]]);
    expect(go("sunmica")).toEqual([items[3]]);
    expect(go("kabza")).toEqual([items[4]]);
    expect(go("cent")).toEqual([items[0]]);
    expect(go(" ")).toEqual([]);
  });
  it("finds people by name or phone", () => {
    const p = [{ name: "Ramesh Contractor", phone: "9810000012" }, { name: "Ramesh Contractor", phone: "9810000099" }];
    expect(findPeople("contr", p)).toHaveLength(2);
    expect(findPeople("00099", p)).toEqual([p[1]]);
  });
});
