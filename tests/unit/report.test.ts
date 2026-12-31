import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/dates";
import { before, billingFor, change, groups, lengthOf, nameOf, readRange, readStep, roughly, roundUp, unitName, whole, yearTo } from "@/lib/report";

it("shows whole rupees", () => expect([whole(150), whole(-12345678), whole(-10), whole(0)]).toEqual(["₹2", "-₹1,23,457", "₹0", "₹0"]));

describe("the dates of a report", () => {
  it("is exactly one year unless other dates are chosen", () => {
    expect(yearTo("2026-12-31")).toEqual({ from: "2026-01-01", to: "2026-12-31" });
    expect(yearTo("2027-03-11")).toEqual({ from: "2026-03-12", to: "2027-03-11" });
    expect(yearTo("2028-02-29")).toEqual({ from: "2027-03-01", to: "2028-02-29" });
    expect(yearTo("2029-02-28")).toEqual({ from: "2028-02-29", to: "2029-02-28" });
    expect(readRange(undefined, undefined, "2026-12-31")).toEqual(yearTo("2026-12-31"));
    expect(readRange("nonsense", "2026-02-31", "2026-12-31")).toEqual(yearTo("2026-12-31"));
  });
  it("takes the dates that were chosen, never looks ahead, and turns them when they are the wrong way round", () => {
    expect(readRange("2026-05-01", "2026-05-31", "2026-12-31")).toEqual({ from: "2026-05-01", to: "2026-05-31" });
    expect(readRange("2026-05-01", "2030-01-01", "2026-12-31")).toEqual({ from: "2026-05-01", to: "2026-12-31" });
    expect(readRange("2026-06-10", "2026-06-01", "2026-12-31")).toEqual({ from: "2026-06-01", to: "2026-06-10" });
    expect(readRange("2031-01-01", undefined, "2026-12-31")).toEqual({ from: "2026-12-31", to: "2026-12-31" });
    expect(readRange(undefined, "2026-06-30", "2026-12-31")).toEqual({ from: "2025-07-01", to: "2026-06-30" });
  });
  it("compares with the same number of days just before", () => {
    const r = { from: "2026-05-01", to: "2026-05-31" }, was = before(r);
    expect(was).toEqual({ from: "2026-03-31", to: "2026-04-30" });
    expect(lengthOf(was)).toBe(31);
  });
  it("opens a short range by day and others by month, and never thousands of days", () => {
    const year = yearTo("2026-12-31"), five = { from: "2022-01-01", to: "2026-12-31" };
    expect([readStep("", { from: "2026-05-01", to: "2026-05-31" }), readStep("", year), readStep("day", year), readStep("year", year), readStep("day", five)]).toEqual(["day", "month", "day", "year", "month"]);
  });
});

describe("days, months and years", () => {
  it("lists each one in order, and marks those the range cuts", () => {
    expect(groups({ from: "2026-11-15", to: "2027-01-31" }, "month")).toEqual([{ key: "2026-11", whole: false }, { key: "2026-12", whole: true }, { key: "2027-01", whole: true }]);
    expect(groups({ from: "2026-03-30", to: "2027-03-31" }, "year")).toEqual([{ key: "25-26", whole: false }, { key: "26-27", whole: true }]);
    expect(groups({ from: "2026-02-27", to: "2026-03-01" }, "day").map((g) => g.key)).toEqual(["2026-02-27", "2026-02-28", "2026-03-01"]);
    expect(groups(yearTo("2026-12-31"), "month").every((g) => g.whole)).toBe(true);
  });
  it("names them", () => expect([nameOf("2026-05", "month"), nameOf("26-27", "year"), nameOf("2026-05-09", "day")]).toEqual(["May 2026", "2026-27", "9 May 2026"]));
});

describe("figures", () => {
  it("gives a change only when there is something to compare with", () => expect([change(150, 100), change(50, 100), change(5, 0), change(0, 100)]).toEqual([50, -50, null, -100]));
  it("shortens amounts the Indian way", () => expect([roughly(0), roughly(950_00), roughly(1_25_000_00), roughly(3_40_00_000_00), roughly(-2_00_000_00)]).toEqual(["₹0", "₹950", "₹1.3 lakh", "₹3.4 crore", "-₹2 lakh"]));
  it("rounds the top of a chart up", () => expect([roundUp(0), roundUp(7), roundUp(1300), roundUp(2000)]).toEqual([1, 10, 2000, 2000]));
  it("names units", () => expect(["sqft", "sheet", "box", "kg"].map(unitName)).toEqual(["sq ft", "sheets", "boxes", "kg"]));
  it("counts how long bills have been made without a break", () => {
    const today = "2026-12-31", daily = (n: number, from = 0) => Array.from({ length: n }, (_, i) => addDays(today, -from - i));
    expect(billingFor([], today)).toBe(0);
    expect(billingFor(daily(1), today)).toBe(1);
    expect(billingFor(daily(40), today)).toBe(40);
    expect(billingFor(daily(60, 100), today)).toBe(0); // old data only
    expect(billingFor([...daily(5), ...daily(60, 30)], today)).toBe(5); // new bills after a long break
  });
});
