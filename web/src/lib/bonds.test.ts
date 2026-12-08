import { describe, expect, it } from "vitest";

import { bondFacts } from "./bonds";

describe("bondFacts", () => {
  it("reads the type, and the maturity only when the code holds a whole date", () => {
    expect(bondFacts({ symbol: "SGBAUG28V", name: "Sovereign Gold Bonds 2020-21 V", isin: "IN0020200153" })).toEqual({ type: "Sovereign gold bond" });
    expect(bondFacts({ symbol: "182D040227", name: "GOI TBILL 182D-04/02/27", isin: "IN002026Y188" })).toEqual({ type: "Treasury bill", maturity: "2027-02-04" });
    expect(bondFacts({ symbol: "91TB271126", name: "91TB271126", isin: "IN002026X1" })).toEqual({ type: "Treasury bill", maturity: "2026-11-27" });
    expect(bondFacts({ symbol: "GS12DEC28C", name: "GS12DEC28C", isin: "IN001228C047" })).toEqual({ type: "Government security", maturity: "2028-12-12" });
    expect(bondFacts({ symbol: "726GS2033", name: "GOI LOAN  7.26% 2033", isin: "IN0020230051" })).toEqual({ type: "Government security" });
    expect(bondFacts({ symbol: "735NABAR31", name: "7.35% TAX FREE TRI SRIIA", isin: "INE261F07057" })).toEqual({ type: "Tax-free" });
    expect(bondFacts({ symbol: "SCL19325A", name: "SCL-19-03-27-NCD", isin: "INE148I07XX1" })).toEqual({ type: "Corporate", maturity: "2027-03-19" });
  });
});
