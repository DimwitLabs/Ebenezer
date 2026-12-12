import { describe, expect, it } from "vitest";

import { metalRate, metalSays } from "./bullion";
import { amount } from "./format";

const rates = { goldPerGram: 13038.6, silverPerGram: 227.08 };

describe("amount", () => {
  it("reads a figure the way it is typed", () => {
    expect(amount("1,80,000")).toBe(180000);
    expect(amount("₹ 2,500.50")).toBe(2500.5);
    expect(amount("1.8L")).toBeCloseTo(180000);
    expect(amount("2 crore")).toBe(20000000);
    expect(amount("45k")).toBe(45000);
    expect(amount("")).toBeNull();
    expect(amount("a lot")).toBeNull();
  });
});

describe("metalSays", () => {
  const band = { item: "Wedding band", metal: "Gold 18K", grams: "5", bought_on: "2026-07-15" };

  it("rates each metal as the server does", () => {
    expect(metalRate("Gold 18K", rates)).toBeCloseTo(9778.95);
    expect(metalRate("Gold 22K", rates)).toBeCloseTo(11952.05);
    expect(metalRate("", rates)).toBe(13038.6);
    expect(metalRate("Silver", rates)).toBe(227.08);
  });

  it("explains a loss only when more was paid than the metal is worth", () => {
    const paid = metalSays({ ...band, cost: "1,80,000" }, rates);
    expect(paid.worth?.title).toBe("The metal alone is worth ₹48,895 today");
    expect(paid.worth?.line).toBe("5 g of 18K at ₹9,779 a gram. I count the metal, so the ₹1.31 L of making charges and stones shows as a loss.");
    expect(paid.then).toBeUndefined();
    expect(metalSays({ ...band, cost: "30000" }, rates).worth?.line).toBe("5 g of 18K at ₹9,779 a gram.");
    expect(metalSays(band, rates).worth?.line).toBe("5 g of 18K at ₹9,779 a gram.");
  });

  it("offers the metal's cost that day only from a rate the person typed, and only while what they paid is empty", () => {
    expect(metalSays(band, rates).then).toBeUndefined();
    expect(metalSays({ ...band, rate_then: "7,420" }, rates).then).toEqual({ line: "18K gold was ₹7,420 a gram on 15 Jul 2026, so the metal cost about ₹37,100.", cost: 37100 });
    expect(metalSays({ ...band, rate_then: "7420", cost: "180000" }, rates).then).toBeUndefined();
    expect(metalSays({ grams: "10", metal: "Silver", rate_then: "90" }, null)).toEqual({ then: { line: "Silver was ₹90 a gram that day, so the metal cost about ₹900.", cost: 900 } });
  });

  it("says nothing until there are grams", () => {
    expect(metalSays({ metal: "Gold 18K", cost: "5000" }, rates)).toEqual({});
  });
});
