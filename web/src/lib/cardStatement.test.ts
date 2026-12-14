import { describe, expect, it } from "vitest";

import type { Page } from "./cas";
import { readCardStatement, spendsCsv } from "./cardStatement";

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

  it("leaves out what it cannot find", () => {
    expect(readCardStatement([page("Nothing useful here")])).toEqual({ spends: [] });
  });
});
