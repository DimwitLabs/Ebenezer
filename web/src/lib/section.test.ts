import { expect, test } from "vitest";

import { OWN_FIELDS, toldSection } from "./section";

test("a told section keeps the usual fields and adds the ones said", () => {
  const s = toldSection({ name: "Watches", valued: "a yearly rate", rate: "6", counts: "left out", fields: "Brand (text), Serviced on (Date), Cost (money), Odd (colour), Plain, (text)" });
  expect(s).toMatchObject({ name: "Watches", valuation: "rate", rate: "6", counts: false });
  expect(s.fields.slice(OWN_FIELDS.length)).toEqual([
    { key: "brand", label: "Brand", type: "text" },
    { key: "serviced_on", label: "Serviced on", type: "date" },
    { key: "odd", label: "Odd", type: "text" },
    { key: "plain", label: "Plain", type: "text" },
  ]);
});

test("a name alone is a counted section valued by your own figure", () => {
  expect(toldSection({ name: "Art" })).toMatchObject({ valuation: "manual", counts: true, rate: "8", fields: OWN_FIELDS });
});
