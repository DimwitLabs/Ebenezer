import { describe, expect, it } from "vitest";

import { remapped } from "./tidy";

describe("remapped", () => {
  const code = `return rows.filter(r => r.scheme).map(r => ({ ...r, date: helpers.date(r.date), charges: String(helpers.number(raw[Number(r._i)]["Stamp Duty"]) + helpers.number(r.charges)) }))`;
  const before = { date: "Trade Date", scheme: "Fund", charges: "Brokerage", folio: "" };
  const none = new Set<string>();

  it("asks for nothing when the columns are matched as they were", () => {
    expect(remapped(code, before, { ...before }, none)).toBe("same");
    expect(remapped(code, before, { date: "Trade Date", scheme: "Fund", charges: "Brokerage" }, none)).toBe("same");
  });

  it("runs the script again when what moved is something it never touches", () => {
    expect(remapped(code, before, { ...before, folio: "Folio No" }, none)).toBe("rerun");
    expect(remapped("return rows.map(r => ({ ...r, amount: helpers.number(r.amount) }))", { amount: "Amt" }, { amount: "Amt", date: "Day" }, none)).toBe("rerun");
  });

  it("asks again when the script reads the field or the column that moved", () => {
    expect(remapped(code, before, { ...before, date: "Order Date" }, none)).toBe("ask");
    expect(remapped(code, before, { ...before, charges: "" }, none)).toBe("ask");
    expect(remapped(code, before, { ...before, folio: "Stamp Duty" }, none)).toBe("ask");
  });

  it("asks again when a newly matched field has rows the script cannot repair", () => {
    expect(remapped(code, before, { ...before, folio: "Folio No" }, new Set(["folio"]))).toBe("ask");
    expect(remapped(code, before, { ...before }, new Set(["folio"]))).toBe("same");
  });
});
