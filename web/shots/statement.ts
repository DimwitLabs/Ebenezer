import type { Scheme, Statement } from "../src/lib/cas";
import { readStatement as read, type Parsed } from "../src/lib/statement";
import type { Page } from "../src/lib/cas";
import * as F from "./fixtures";

export * from "../src/lib/statement";

// Any file stands in for this CAS, so the review can be seen without a real statement: one fund matches, one has a new SIP to add, one disagrees, and one is new.
function demo(): Statement {
  const from = F.dayBack(180);
  const [banyan, cheeryble, pickwick] = F.FUNDS_HELD;
  const scheme = (isin: string, name: string, close: number, nav: number, extra: Scheme["transactions"] = []): Scheme => {
    const transactions = F.funds.rows
      .map((r) => r.data as Record<string, string | number>)
      .filter((d) => d.isin === isin && String(d.date) >= from)
      .map((d) => ({ date: String(d.date), description: "Purchase - SIP", amount: Number(d.amount), units: Number(d.units), nav: Number(d.nav), balance: null, type: "purchase" as const }));
    return { name, code: "", isin, rta: "CAMS", advisor: null, open: 0, close, nav, value: close * nav, valuedOn: F.today, cost: null, transactions: [...transactions, ...extra] };
  };
  const held = (isin: string) => F.funds.holdings.find((h) => h.isin === isin)?.quantity ?? 0;
  const nav = (isin: string) => F.funds.navs[isin];
  const sip = 10000 / nav(banyan.isin);
  return {
    from,
    to: F.today,
    warnings: [],
    folios: [
      { folio: banyan.folio, amc: "Banyan Mutual Fund", pan: "", schemes: [scheme(banyan.isin, banyan.name, Math.round((held(banyan.isin) + sip) * 1000) / 1000, nav(banyan.isin), [{ date: F.today, description: "Purchase - SIP", amount: 10000, units: Math.round(sip * 1000) / 1000, nav: nav(banyan.isin), balance: null, type: "purchase" }])] },
      { folio: cheeryble.folio, amc: "Cheeryble Mutual Fund", pan: "", schemes: [scheme(cheeryble.isin, cheeryble.name, held(cheeryble.isin), nav(cheeryble.isin))] },
      { folio: pickwick.folio, amc: "Pickwick Mutual Fund", pan: "", schemes: [scheme(pickwick.isin, pickwick.name, held(pickwick.isin) - 12.5, nav(pickwick.isin))] },
      {
        folio: "55021934/88",
        amc: "Dorrit Mutual Fund",
        pan: "",
        schemes: [{ name: "Dorrit Liquid Fund – Direct Growth", code: "", isin: "INF0DRT01LQ4", rta: "KFintech", advisor: null, open: 0, close: 18.204, nav: 3296.4, value: 60008, valuedOn: F.today, cost: 60000, transactions: [{ date: F.dayBack(40), description: "Purchase", amount: 60000, units: 18.204, nav: 3296.0, balance: 18.204, type: "purchase" }] }],
      },
    ],
  };
}

export function readStatement(pages: Page[]): Parsed {
  return pages.length > 0 ? read(pages) : { type: "cams", st: demo() };
}
