import { describe, expect, it } from "vitest";

import type { Field } from "./api";
import { applyMapping, guessMapping, parseCSV } from "./csv";

describe("parseCSV", () => {
  it("reads quoted cells with commas and doubled quotes", () => {
    const t = parseCSV('Date,Stock,Qty\n2025-01-02,"ITC, Ltd",10\n2025-01-03,"Say ""hi""",5\n');
    expect(t.headers).toEqual(["Date", "Stock", "Qty"]);
    expect(t.rows).toEqual([
      ["2025-01-02", "ITC, Ltd", "10"],
      ["2025-01-03", 'Say "hi"', "5"],
    ]);
  });

  it("detects tabs from a spreadsheet paste and skips blank lines", () => {
    const t = parseCSV("Date\tSymbol\r\n\r\n2025-01-02\tITC\r\n");
    expect(t.rows).toEqual([["2025-01-02", "ITC"]]);
  });
});

describe("parseCSV, losing nothing", () => {
  it("keeps commas, quotes and line breaks inside quoted cells", () => {
    const t = parseCSV('Date,Note,Amount\r\n2025-01-02,"Rent, March\nand deposit","1,80,000"\r\n2025-01-03,"He said ""ok""",500\r\n');
    expect(t.rows).toEqual([
      ["2025-01-02", "Rent, March\nand deposit", "1,80,000"],
      ["2025-01-03", 'He said "ok"', "500"],
    ]);
  });

  it("reads a sheet paste by its tabs, whatever commas its cells hold", () => {
    const t = parseCSV("Name, as on PAN\tAmount, INR\tDate\nSharma, Rahul\t1,80,000\t12-03-2024\nIyer, Meera\t2,500\t\n");
    expect(t.headers).toEqual(["Name, as on PAN", "Amount, INR", "Date"]);
    expect(t.rows).toEqual([
      ["Sharma, Rahul", "1,80,000", "12-03-2024"],
      ["Iyer, Meera", "2,500", ""],
    ]);
  });

  it("drops a BOM and trailing blank lines, and nothing else", () => {
    const t = parseCSV('﻿"Date",Qty\n2025-01-02,10\n2025-01-03,\n\n  \n,\n\n');
    expect(t.headers).toEqual(["Date", "Qty"]);
    expect(t.rows).toEqual([
      ["2025-01-02", "10"],
      ["2025-01-03", ""],
    ]);
  });

  it("takes a stray quote as a letter, not the start of a cell that never ends", () => {
    const t = parseCSV('Item\tSize\tQty\nPipe\t"6 inch\t4\nElbow\t2" bend\t9\n"Tee" joint\t1"\t2\n');
    expect(t.rows).toEqual([
      ["Pipe", '"6 inch', "4"],
      ["Elbow", '2" bend', "9"],
      ['"Tee" joint', '1"', "2"],
    ]);
  });

  it("keeps a column whose header repeats or is missing, and cells past the last header", () => {
    const t = parseCSV("Date,Amount,Amount,,Note\n2025-01-02,10,20,x,y,extra\n");
    expect(t.headers).toEqual(["Date", "Amount", "Amount (2)", "Column 4", "Note", "Column 6"]);
    expect(t.rows).toEqual([["2025-01-02", "10", "20", "x", "y", "extra"]]);
    expect(applyMapping(t, { a: "Amount", b: "Amount (2)" })).toEqual([{ a: "10", b: "20" }]);
  });

  it("reads every row of a long paste", () => {
    const body = Array.from({ length: 5000 }, (_, i) => `2025-01-02\tRow ${i}\t${i}`).join("\n");
    const t = parseCSV(`Date\tItem\tQty\n${body}`);
    expect(t.rows.length).toBe(5000);
    expect(t.rows[4999]).toEqual(["2025-01-02", "Row 4999", "4999"]);
  });
});

describe("guessMapping", () => {
  const fields: Field[] = [
    { key: "date", label: "Date", type: "date" },
    { key: "symbol", label: "Symbol", type: "text" },
    { key: "action", label: "Action", type: "choice" },
    { key: "quantity", label: "Quantity", type: "number" },
    { key: "price", label: "Price", type: "money" },
  ];

  it("maps broker headers to fields without reusing a column", () => {
    const m = guessMapping(["Trade Date", "Stock Symbol", "Buy/Sell", "Qty", "Trade Price", "Order ID"], fields);
    expect(m).toEqual({ date: "Trade Date", symbol: "Stock Symbol", action: "Buy/Sell", quantity: "Qty", price: "Trade Price" });
  });

  it("skips a column whose values don't fit, and knows a holdings list's totals", () => {
    const funds: Field[] = [
      { key: "date", label: "Date", type: "date" },
      { key: "amount", label: "Amount", type: "money" },
    ];
    const t = {
      headers: ["sip_amount", "sip_date", "total_invested", "created_at"],
      rows: [
        ["0", "0", "250000", "2023-01-04"],
        ["7500", "15", "410000", "2023-01-04"],
      ],
    };
    const m = guessMapping(t.headers, funds, (h) => t.rows.map((r) => r[t.headers.indexOf(h)]));
    expect(m).toEqual({ amount: "total_invested" });
  });

  it("takes a column of figures written with commas, brackets or a rupee sign", () => {
    const t = {
      headers: ["Price", "Charges"],
      rows: [
        ["1,450.50", "(20)"],
        ["₹3,620.00", "-"],
        ["428.10", "7.5%"],
      ],
    };
    const m = guessMapping(t.headers, fields.concat({ key: "charges", label: "Charges", type: "money" }), (h) => t.rows.map((r) => r[t.headers.indexOf(h)]));
    expect(m).toEqual({ price: "Price", charges: "Charges" });
  });

  it("prefers the field's own name to a synonym", () => {
    const m = guessMapping(["Date", "Narration", "Amount", "Balance"], [{ key: "balance", label: "Balance", type: "money" }]);
    expect(m).toEqual({ balance: "Balance" });
  });

  it("applies the mapping", () => {
    const rows = applyMapping({ headers: ["Qty", "Ticker"], rows: [["3", "TCS"]] }, { quantity: "Qty", symbol: "Ticker" });
    expect(rows).toEqual([{ quantity: "3", symbol: "TCS" }]);
  });
});
