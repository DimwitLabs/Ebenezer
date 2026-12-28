import { describe, expect, it } from "vitest";

import type { Page } from "./cas";
import { matchCard, readCardStatement, spendsCsv, statementWords } from "./cardStatement";

const page = (...lines: string[]): Page => lines.map((text, i) => ({ baseline: -i, glyphs: [], text }));

describe("readCardStatement", () => {
  it("reads labels with their values beside them", () => {
    const st = readCardStatement([
      page(
        "HDFC Bank Credit Card Statement",
        "Regalia Gold Credit Card",
        "Statement Date : 12 Nov 2026",
        "Payment Due Date 02/12/2026",
        "Total Amount Due ₹ 45,310.50 Minimum Amount Due ₹ 2,265.00",
        "Credit Limit 3,00,000",
        "14/10/2026 SWIGGY BANGALORE 524.00",
        "15/10/2026 PAYMENT RECEIVED THANK YOU 20,000.00 Cr",
        "18 Oct 26 AMAZON PAY INDIA 1,299.00 Dr",
        "19/10/2026 PAYMENT RECEIVED 20,000.00",
        "20/10/2026 MYNTRA REFUND 899.00",
        "21/10/2026 NEFT FROM SAVINGS + 5,000.00",
      ),
    ]);
    expect(st).toMatchObject({ bank: "HDFC Bank", name: "Regalia Gold", on: "2026-11-12", due: "2026-12-02", balance: 45310.5, limit: 300000 });
    expect(readCardStatement([page("American Express® Platinum Card", "Primary Card Member")])).toMatchObject({ bank: "American Express", name: "Platinum", network: "amex" });
    expect(st.spends).toEqual([
      { date: "2026-10-14", description: "SWIGGY BANGALORE", amount: 524 },
      { date: "2026-10-18", description: "AMAZON PAY INDIA", amount: 1299 },
    ]);
    expect(spendsCsv(st, "Regalia, Gold").split("\n")[1]).toBe('2026-10-14,SWIGGY BANGALORE,524,"Regalia, Gold"');
  });

  it("reads a summary table whose values sit under their labels", () => {
    const st = readCardStatement([page("Statement Date Payment Due Date Total Dues Minimum Amount Due", "12/11/2026 02/12/2026 45,310.50 2,265.00")]);
    expect(st).toMatchObject({ on: "2026-11-12", due: "2026-12-02", balance: 45310.5 });
    expect(st.spends).toEqual([]);
  });

  it("takes the whole limit, not what is left of it, and owes nothing on a card in credit", () => {
    expect(readCardStatement([page("Available Credit Limit 1,00,000 Credit Limit 3,00,000", "Total Amount Due 1,200.00 Cr")])).toMatchObject({ limit: 300000, balance: 0 });
    expect(readCardStatement([page("Available Credit Limit Total Credit Limit", "1,00,000 3,00,000")]).limit).toBe(300000);
  });

  it("takes the value under each label where a table has columns it has no label for", () => {
    // Each word sits at its own place across the page, as a PDF gives it.
    const placed = (...cells: [x: number, text: string][]) => ({
      baseline: 0,
      text: cells.map(([, t]) => t).join(" "),
      glyphs: cells.flatMap(([x, t]) => [...t.replace(/\s/g, "")].map((ch, i) => ({ text: ch, x0: x + i * 5, x1: x + i * 5 + 5, h: 8 }))),
    });
    const st = readCardStatement([
      [
        placed([0, "Opening Balance Rs"], [120, "New Credits Rs"], [240, "New Debits Rs"], [360, "Closing Balance Rs"], [480, "Minimum Payment Rs"]),
        placed([20, "52,310.00"], [140, "52,310.00"], [260, "18,450.75"], [380, "18,450.75"], [500, "923.00"]),
      ],
    ]);
    expect(st.balance).toBe(18450.75);
    const gap = readCardStatement([[placed([0, "Opening Balance Rs"], [360, "Closing Balance Rs"]), placed([20, "52,310.00"])]]);
    expect(gap.balance).toBeUndefined();
  });

  it("leaves out what it cannot find", () => {
    expect(readCardStatement([page("Nothing useful here")])).toEqual({ spends: [] });
  });
});

describe("matchCard", () => {
  const amex = (name: string) => ({ bank: "American Express", name });
  const [platinum, reserve] = [amex("Platinum"), amex("Platinum Reserve Credit Card")];
  const read = (...lines: string[]) => [readCardStatement([page(...lines)]), statementWords([page(...lines)])] as const;

  it("never takes Platinum Reserve for Platinum, or the other way", () => {
    expect(matchCard(...read("American Express® Platinum ReserveSM Credit Card", "Closing Balance 1,200.00"), [platinum, reserve])).toEqual({ card: reserve, among: [] });
    expect(matchCard(...read("American Express® Platinum Card", "Closing Balance 1,200.00"), [platinum, reserve])).toEqual({ card: platinum, among: [] });
  });

  it("asks when the statement names a card that only starts like a saved one, or names none of several", () => {
    expect(matchCard(...read("American Express Platinum Reserve Credit Card"), [platinum])).toEqual({ card: null, among: [platinum] });
    expect(matchCard(...read("American Express", "Closing Balance 1,200.00"), [platinum, reserve])).toEqual({ card: null, among: [platinum, reserve] });
    expect(matchCard(...read("American Express Platinum Card", "Upgrade to Platinum Reserve today"), [platinum, reserve])).toEqual({ card: null, among: [platinum, reserve] });
  });

  it("gives a bank's only card a statement that names no card, and adds a card for a bank it has none of", () => {
    expect(matchCard(...read("American Express", "Closing Balance 1,200.00"), [platinum])).toEqual({ card: platinum, among: [] });
    expect(matchCard(...read("HDFC Bank Regalia Gold Credit Card"), [platinum])).toEqual({ card: null, among: [] });
  });
});
