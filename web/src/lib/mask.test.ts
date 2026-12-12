import { describe, expect, it } from "vitest";

import { madeUp, madeUpRows, mask, pickSample } from "./mask";

describe("mask", () => {
  it("keeps the layout words and the shape of everything else", () => {
    const out = mask("Folio No: 1234567/89 PAN: ABCDE1234F Rahul Sharma, 12 MG Road");
    expect(out).toMatch(/^Folio No: \d{7}\/\d{2} PAN: X{5}\d{4}X Xxxxx Xxxxxx, \d{2} XX Xxxx$/);
    expect(out).not.toContain("Rahul");
    expect(out).not.toContain("ABCDE");
  });

  it("disguises names in scripts that have no case", () => {
    expect(mask("राहुल शर्मा 张伟")).toBe("xxxxx xxxxx xx");
  });

  it("keeps a transaction line readable as one", () => {
    const out = mask("12-Jan-2024 Purchase - SIP 5,000.00 123.456 40.5000");
    expect(out).toMatch(/^\d\d-Jan-\d{4} Purchase - SIP \d,\d{3}\.\d\d \d{3}\.\d{3} \d\d\.\d{4}$/);
    expect(out.replace(/\d/g, "")).toBe("-Jan- Purchase - SIP ,. . .");
  });
});

describe("madeUp", () => {
  const shape = (s: string) =>
    s
      .replace(/\p{Lu}/gu, "A")
      .replace(/\p{Ll}/gu, "a")
      .replace(/\d/g, "9");

  it("swaps a name for another of the same shape", () => {
    const out = madeUp("HDFC Bank Ltd");
    expect(out).toMatch(/^[A-Z]{4} Bank [A-Z][a-z]{2}$/);
    expect(out).not.toContain("HDFC");
    expect(out).not.toContain("Ltd");
  });

  it("keeps a number's length, separators, sign, decimals and currency, and changes every digit but 0", () => {
    for (const v of ["1,80,000", "₹ 1,23,456.50", "(250.75)", "-42.5", "7.1%", "Rs. 99", "INF879O01027", "12345678/90"]) {
      const out = madeUp(v);
      expect(shape(out)).toBe(shape(v));
      [...v].forEach((c, i) => /[1-9]/.test(c) && expect(out[i]).not.toBe(c));
      [...v].forEach((c, i) => /[^1-9A-Za-z]/.test(c) && expect(out[i]).toBe(c));
    }
  });

  it("gives another date in the same format, still valid and still saying which number is the day", () => {
    const formats: [string, RegExp][] = [
      ["2024-06-18", /^20(2[123])-(0[1-9]|1[0-2])-(1[3-9]|2[0-8])$/],
      ["03-04-2024", /^(0[1-9]|1[0-2])-(0[1-9]|1[0-2])-202[123]$/],
      ["18/6/24", /^(1[3-9]|2[0-8])\/([1-9]|1[0-2])\/2[123]$/],
      ["6/18/2024", /^([1-9]|1[0-2])\/(1[3-9]|2[0-8])\/202[123]$/],
      ["03-Apr-24", /^(0[1-9]|1[0-2])-(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)-2[123]$/],
      ["12 APRIL 2023", /^(0?[1-9]|1[0-2]) [A-Z]{3,9} 202[012]$/],
      ["Jan 2, 2006", /^[A-Z][a-z]{2} ([1-9]|1[0-2]), 200[345]$/],
      ["2024-06-18 09:30:00", /^202[123]-\d\d-\d\d 09:30:00$/],
    ];
    for (const [v, re] of formats) {
      expect(madeUp(v)).toMatch(re);
      expect(madeUp(v)).not.toBe(v);
    }
    expect(madeUp("03-04-2024 Rahul Sharma")).not.toContain("Rahul");
  });

  it("leaves empty cells empty and is the same every time", () => {
    expect(madeUp("")).toBe("");
    expect(madeUp("  ")).toBe("  ");
    expect(madeUp("Parag Parikh Flexi Cap Fund - Direct Growth")).toBe(madeUp("Parag Parikh Flexi Cap Fund - Direct Growth"));
  });
});

describe("madeUpRows", () => {
  const headers = ["Trade Date", "Client", "Scrip", "Side", "Qty", "Rate", "Stamp Duty", "Note", "Holder"];
  const lines = [
    ["12-03-2024", "Rahul Sharma", "HDFC Bank Ltd", "Buy", "10", "1,450.50", "1.20", "", "Asha"],
    ["13-03-2024", "Rahul Sharma", "Infosys Limited", "Sell", "5", "1,620.00", "", "B", "Vikram"],
    ["14-03-2024", "Rahul Sharma", "HDFC Bank Ltd", "Buy", "20", "1,461.25", "2.40", "", "Asha"],
    ["15-03-2024", "Rahul Sharma", "Tata Motors", "Sell", "8", "980.00", "0.90", "", "Vikram"],
    ["16-03-2024", "Rahul Sharma", "Infosys Limited", "Buy", "3", "1,655.75", "0.60", "", "Asha"],
    ["19-03-2024", "Rahul Sharma", "Tata Motors", "Buy", "12", "975.10", "1.10", "", "Vikram"],
    ["", "", "Grand Total", "", "58", "", "6.20", "", ""],
  ];
  const raw = lines.map((l) => Object.fromEntries(headers.map((h, i) => [h, l[i]])));
  const mapping = { date: "Trade Date", symbol: "Scrip", action: "Side", quantity: "Qty", price: "Rate" };
  const fields = [
    { key: "date", type: "date" },
    { key: "symbol", type: "text" },
    { key: "action", type: "choice", choices: ["Buy", "Sell"] },
    { key: "quantity", type: "number" },
    { key: "price", type: "money" },
  ];
  const mapped = raw.map((r) => Object.fromEntries(Object.entries(mapping).map(([k, h]) => [k, r[h]])));
  const problems = raw.map((r) => (r["Trade Date"] ? [] : ["Date is empty", "Action is empty"]));
  const picks = pickSample(raw, problems);
  const sample = madeUpRows(raw, mapped, mapping, fields, picks);

  it("picks a usual row, the totals line and a row with a gap", () => {
    expect(picks).toEqual([0, 6, 1]);
  });

  it("lets no real cell longer than two characters through, save layout words", () => {
    const real = new Set(lines.flat().filter((v) => v.length > 2));
    const structural = new Set(["Buy", "Sell", "Grand Total"]);
    const sent = sample.flatMap((s) => [...Object.values(s.raw), ...Object.values(s.row)]);
    expect(sent.filter((v) => real.has(v) && !structural.has(v))).toEqual([]);
    expect(JSON.stringify(sample)).not.toMatch(/Rahul|Sharma|HDFC|Infosys|Tata|1,450|1,620|Asha|Vikram/);
  });

  it("keeps each row's shape, its blanks and its labels, and matches the mapped row to the original", () => {
    expect(sample[0].raw["Scrip"]).toMatch(/^[A-Z]{4} Bank [A-Z][a-z]{2}$/);
    expect(sample[0].raw["Rate"]).toMatch(/^\d,\d{3}\.\d0$/);
    expect(sample[0].raw["Side"]).toBe("Buy");
    expect(sample[0].raw["Note"]).toBe("");
    expect(sample[2].raw["Stamp Duty"]).toBe("");
    expect(sample[2].raw["Note"]).toBe("B");
    expect(sample[1].raw["Scrip"]).toBe("Grand Total");
    expect(sample[0].row).toEqual({ date: sample[0].raw["Trade Date"], symbol: sample[0].raw["Scrip"], action: "Buy", quantity: sample[0].raw["Qty"], price: sample[0].raw["Rate"] });
  });

  it("makes up the same rows every time", () => {
    expect(madeUpRows(raw, mapped, mapping, fields, picks)).toEqual(sample);
  });
});
