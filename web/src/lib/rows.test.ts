import { describe, expect, it } from "vitest";
import type { Field } from "./api";
import { check, flipSign, howFilled, negatives, preview } from "./rows";

describe("howFilled", () => {
  const now = Date.parse("2026-12-11T12:00:00Z");

  it("says how a section's rows got there", () => {
    expect(howFilled({ rows: 1, holdings: 0, lastImport: null }, now)).toBe("1 row · added by hand");
    expect(howFilled({ rows: 212, holdings: 18, lastImport: "2026-12-08T09:00:00Z" }, now)).toBe("212 rows · 18 holdings · imported 3 days ago");
    expect(howFilled({ rows: 4, holdings: 1, lastImport: "2026-12-11T09:00:00Z" }, now)).toBe("4 rows · 1 holding · imported today");
    expect(howFilled({ rows: 0, holdings: 0, lastImport: "2026-12-08T09:00:00Z" }, now)).toBe("No rows yet");
  });
});

describe("preview", () => {
  it("reads only whole sell words as sells", () => {
    const rows = ["Buy", "SIP", "Split", "Switch in", "Bonus"].map((action) => ({ symbol: "ITC", action, quantity: "10", price: "1" }));
    expect(preview("stocks", [...rows, { symbol: "ITC", action: "Sell", quantity: "20", price: "1" }])[0].quantity).toBe(30);
  });

  it("treats bracketed units and switch-outs as money going out", () => {
    const rows = [
      { scheme: "Fund", action: "Purchase", units: "100", amount: "1000" },
      { scheme: "Fund", action: "Transfer", units: "(12.5)", amount: "125" },
      { scheme: "Fund", action: "Switch-Out", units: "7.5", amount: "75" },
    ];
    expect(preview("funds", rows)[0].quantity).toBe(80);
  });

  it("flags a zero amount and an over-long text where the field forbids them", () => {
    const fields = [
      { key: "amount", label: "Amount", type: "money", nonzero: true },
      { key: "item", label: "What", type: "text", max: 5 },
    ] as Field[];
    expect(
      check(
        [
          { amount: "0.00", item: "Coffee" },
          { amount: "-40", item: "Tea" },
        ],
        fields,
      ).map((c) => c.problems),
    ).toEqual([["Amount is zero", "What is longer than 5 characters"], []]);
  });

  it("flags a date that has the shape of one but does not exist", () => {
    const date = [{ key: "date", label: "Date", type: "date" as const, required: true }];
    expect(check([{ date: "2024-13-40" }], date)[0].problems).toEqual(["Date is not a date"]);
    const cost = [{ key: "cost", label: "Cost", type: "money" as const }];
    expect(check([{ cost: "1.8L" }, { cost: "Rs 2 crore" }, { cost: "(1,250.50)" }, { cost: "-42" }], cost).every((c) => c.problems.length === 0)).toBe(true);
    expect(check([{ cost: "about two lakh" }, { cost: "2024-01-05" }, { cost: "12-34" }], cost).map((c) => c.problems)).toEqual(Array(3).fill(["Cost is not a number"]));
    expect(check([{ date: "2024-02-30" }], date)[0].problems).toEqual(["Date is not a date"]);
    expect(check([{ date: "2024-02-29" }, { date: "18/06/2024" }, { date: "2024-06-18 00:00:00" }, { date: "12 Apr 2023" }], date).every((c) => c.problems.length === 0)).toBe(true);
  });

  it("counts negative amounts and flips a sign either way", () => {
    expect(negatives([{ amount: "-200" }, { amount: "(1,250.50)" }, { amount: "42" }, { amount: "" }], "amount")).toBe(2);
    expect(["-200", "(1,250.50)", "42", "+7", " "].map(flipSign)).toEqual(["200", "1,250.50", "-42", "-7", ""]);
  });
});
