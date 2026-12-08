import { describe, expect, it } from "vitest";

import { HISTORIES, sides } from "./history";

describe("histories", () => {
  it("reads a column of buys and sells as a history", () => {
    expect(sides(["Buy", "sell", "BUY"])).toBe(true);
    expect(sides(["Gold 24K", "Silver"])).toBe(false);
  });

  it("nets digital gold to what is still held, at average cost", () => {
    const rows = [
      { bought_on: "2024-01-10", action: "Buy", grams: "2", cost: "12000" },
      { bought_on: "2024-03-05", action: "Buy", grams: "2", cost: "14000" },
      { bought_on: "2024-06-01", action: "Sell", grams: "1", cost: "7200" },
    ];
    expect(HISTORIES.gold.fold(rows, "")).toEqual([{ item: "Digital gold", metal: "", grams: "3", bought_on: "2024-01-10", cost: "19500" }]);
  });

  it("keeps a statement's newest balance, whichever way the file runs", () => {
    const up = [
      { date: "2026-09-01", balance: "1000", debit: "200", description: "UPI/Swiggy" },
      { date: "2026-09-30", balance: "800", debit: "", description: "Interest" },
      { date: "2026-09-30", balance: "750", debit: "50", description: "ATM" },
    ];
    expect(HISTORIES.savings.fold(up, "HDFC savings")).toEqual([{ account: "HDFC savings", balance: "750", as_of: "2026-09-30" }]);
    expect(HISTORIES.savings.fold([...up].reverse(), "HDFC savings")[0].balance).toBe("750");
    expect(HISTORIES.savings.debits?.(up)).toEqual([
      { date: "2026-09-01", item: "UPI/Swiggy", amount: "200" },
      { date: "2026-09-30", item: "ATM", amount: "50" },
    ]);
  });
});
