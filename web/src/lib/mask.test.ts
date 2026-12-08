import { describe, expect, it } from "vitest";

import { mask } from "./mask";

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
