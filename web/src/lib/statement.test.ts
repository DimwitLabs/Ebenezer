import { describe, expect, it } from "vitest";

import { fromReader, reviewCams, selfCheck } from "./statement";

describe("fromReader", () => {
  it("groups fund transactions by folio and scheme, signs units out, and counts lines it can't use", () => {
    const p = fromReader(
      [
        { type: "transaction", date: "2023-01-12", scheme: "Pickwick Flexi Cap Fund", isin: "INF000K01AB1", folio: "123", action: "SIP", units: "10.5", amount: "500", nav: "47.6" },
        { type: "transaction", date: "2023-06-01", scheme: "Pickwick Flexi Cap Fund", isin: "inf000k01ab1", folio: "123", action: "Redemption", units: "4", amount: "220", nav: "55" },
        { type: "transaction", date: "12 Jan", scheme: "Pickwick Flexi Cap Fund", folio: "123", action: "SIP", units: "1" },
        { type: "balance", scheme: "Pickwick Flexi Cap Fund", isin: "INF000K01AB1", folio: "123", units: "6.5", on: "2023-06-30" },
      ],
      "Pickwick fund statement",
    );
    expect(p.type).toBe("cams");
    if (p.type !== "cams") return;
    expect(p.st.to).toBe("2023-06-30");
    expect(p.st.folios).toHaveLength(1);
    const s = p.st.folios[0].schemes[0];
    expect(s.close).toBe(6.5);
    expect(s.transactions.map((t) => [t.type, t.units])).toEqual([
      ["sip", 10.5],
      ["redemption", -4],
    ]);
    expect(p.st.warnings).toEqual(["I left out 1 line the reader couldn't make sense of."]);
  });

  it("reads holdings as of the statement's date", () => {
    const p = fromReader([{ type: "holding", on: "2024-03-31", isin: "INE000A01011", name: "Pickwick Ltd", kind: "stocks", quantity: "20", price: "", value: "3000", cost: "" }], "Broker holdings");
    expect(p.type).toBe("demat");
    if (p.type !== "demat") return;
    expect(p.st.to).toBe("2024-03-31");
    expect(p.st.holdings[0]).toMatchObject({ quantity: 20, price: 150, value: 3000, cost: null });
  });
});

describe("reviewCams", () => {
  const isin = "INF769K01HH0";
  const statement = (open: number) =>
    fromReader(
      [
        ...(open ? [{ type: "opening", scheme: "FANG+", isin, folio: "9", units: String(open) }] : []),
        { type: "transaction", date: "2025-01-10", scheme: "FANG+", isin, folio: "9", action: "Purchase", units: "20", amount: "500", nav: "25" },
        { type: "balance", scheme: "FANG+", isin, folio: "9", units: String(open + 20), on: "2026-10-15" },
      ],
      "Mirae statement",
    );
  const held = (quantity: number) => [{ kind: "funds", isin, name: "FANG+", quantity, cost: 0 }] as never;

  it("counts a stand-in holding as replaced by the statement's real transactions", () => {
    const p = statement(0);
    if (p.type !== "cams") throw new Error();
    const rows = [{ id: "1", createdAt: "", basis: "snapshot", data: { date: "2026-10-15", scheme: "FANG+", isin, action: "Purchase", units: 20, amount: 500 } }];
    const [item] = reviewCams(p.st, held(20), rows);
    expect([item.status, item.label]).toEqual(["adds", "Adds 1 transaction"]);
    expect(item.note).toMatch(/Replaces the 20/);
  });

  it("starts a fund held before the period with its opening balance", () => {
    const p = statement(100);
    if (p.type !== "cams") throw new Error();
    expect(p.st.warnings).toEqual([]);
    const items = reviewCams(p.st, held(0), []);
    expect(items.map((i) => [i.status, i.basis ?? ""])).toEqual([
      ["adds", ""],
      ["missing", "opening"],
    ]);
    expect(items[1].rows[0]).toMatchObject({ date: "2025-01-10", units: "100" });
  });

  it("works the opening balance out from the closing one, whatever the reader guessed", () => {
    const p = fromReader(
      [
        { type: "opening", scheme: "FANG+", isin, folio: "9", units: "6509.086" },
        { type: "transaction", date: "2025-01-10", scheme: "FANG+", isin, folio: "9", action: "Purchase", units: "6509.086", amount: "500", nav: "25" },
        { type: "balance", scheme: "FANG+", isin, folio: "9", units: "6509.086", on: "2026-10-15" },
      ],
      "Mirae statement",
    );
    if (p.type !== "cams") throw new Error();
    expect(p.st.warnings).toEqual([]);
    expect(reviewCams(p.st, held(0), []).map((i) => i.status)).toEqual(["adds"]);
  });
});

describe("selfCheck", () => {
  const txn = (units: string) => ({ type: "transaction", date: "2025-01-10", scheme: "Pickwick Fund", isin: "INF000K01AB1", folio: "1", action: "Purchase", units, amount: "500", nav: "25" });
  const balance = (units: string) => ({ type: "balance", scheme: "Pickwick Fund", isin: "INF000K01AB1", folio: "1", units, on: "2026-10-15" });

  it("passes a reader whose transactions agree with the closing balance", () => {
    expect(selfCheck(fromReader([txn("20"), txn("30"), balance("50")], "x"))).toBeNull();
  });

  it("says what failed, with counts but none of the statement's own numbers", () => {
    const said = selfCheck(fromReader([txn("20"), txn("20"), txn("30"), balance("50")], "x"));
    expect(said).toMatch(/^For 1 of 1 funds, the transactions you return add up to more units/);
    expect(said).not.toMatch(/50|70|Pickwick|INF000/);
  });

  it("asks for balances when there are none to check against", () => {
    expect(selfCheck(fromReader([txn("20")], "x"))).toMatch(/no closing unit balance/);
  });
});
