import type { HeldOn, Row } from "./api";
import { cleanSchemeName, parseStatement, reconcile, schemeRows, type Folio, type Page, type Scheme, type Statement, type TxnType } from "./cas";
import { depositoryOf, parseDepository, type DematHolding, type DematStatement, type HoldingKind } from "./depository";
import { date as showDate, plural, qty } from "./format";

// about is what the person said a statement is, when a reader the model wrote read it.
export type Parsed = { type: "cams"; st: Statement; about?: string } | { type: "demat"; st: DematStatement; about?: string };

export function readStatement(pages: Page[]): Parsed {
  const text = pages.flat().map((l) => l.text).join("\n");
  const cams = /CAMSCASWS|KFINCASWS/.test(text);
  const depository = cams ? null : depositoryOf(text);
  if (depository) {
    const st = parseDepository(pages, depository);
    if (!st.to) throw new Error(`I couldn't find the statement period in this ${depository} statement.`);
    if (st.holdings.length === 0) throw new Error(`I found no holdings in this ${depository} statement.`);
    return { type: "demat", st };
  }
  const st = parseStatement(pages);
  // Folios with no fund read under them mean the layout is one this reader doesn't know, as with some fund houses' own statements.
  if (st.folios.every((f) => f.schemes.length === 0)) {
    if (cams && st.folios.length === 0) throw new Error("I found no folios. Is this the detailed CAMS or KFintech statement?");
    throw new Unknown();
  }
  if (!st.to) throw new Error("I couldn't find the statement period.");
  return { type: "cams", st };
}

export class Unknown extends Error {
  constructor() {
    super("I don't have a reader for this statement yet");
    this.name = "Unknown";
  }
}

const ISIN = /^IN[A-Z0-9]{9}\d$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const KINDS = new Set(["stocks", "funds", "bonds"]);
const TYPES: Record<string, TxnType> = {
  purchase: "purchase",
  sip: "sip",
  redemption: "redemption",
  "switch in": "switch_in",
  "switch out": "switch_out",
  "dividend reinvest": "dividend_reinvest",
  "dividend payout": "dividend_payout",
  other: "gift_in",
};

const num = (v: string | undefined) => {
  const n = Number(v ?? "");
  return v !== undefined && v.trim() !== "" && Number.isFinite(n) ? n : null;
};
const isin = (v: string | undefined) => {
  const s = (v ?? "").trim().toUpperCase();
  return ISIN.test(s) ? s : null;
};
const latest = (days: string[]) =>
  days
    .filter((d) => DAY.test(d))
    .sort()
    .at(-1) ?? null;

/** Turns what a model-written reader returned into the shapes the review already knows; rows it can't use are counted, never guessed at. */
export function fromReader(rows: Record<string, string>[], about: string): Parsed {
  const txns = rows.filter((r) => r.type === "transaction");
  let dropped = 0;
  if (txns.length > 0) {
    const folios = new Map<string, Folio>();
    const schemeOf = (folio: string, name: string, code: string | null) => {
      const f = folios.get(folio) ?? { folio, amc: "", pan: "", schemes: [] };
      folios.set(folio, f);
      const key = code ?? nameKey(name);
      let s = f.schemes.find((x) => (x.isin ?? nameKey(x.name)) === key);
      if (!s) {
        s = { name, code: "", isin: code, rta: "", advisor: null, open: 0, close: null, nav: null, value: null, valuedOn: null, cost: null, transactions: [] } satisfies Scheme;
        f.schemes.push(s);
      }
      return s;
    };
    for (const r of txns) {
      const units = num(r.units);
      const type = TYPES[(r.action ?? "").trim().toLowerCase()];
      const name = (r.scheme ?? "").trim();
      if (!DAY.test(r.date ?? "") || !units || !type || !name) {
        dropped++;
        continue;
      }
      const out = type === "redemption" || type === "switch_out";
      schemeOf((r.folio ?? "").trim(), name, isin(r.isin)).transactions.push({
        date: r.date,
        description: r.action,
        amount: num(r.amount),
        units: out ? -Math.abs(units) : units,
        nav: num(r.nav),
        balance: null,
        type,
      });
    }
    for (const r of rows.filter((x) => x.type === "balance" || x.type === "opening")) {
      const units = num(r.units);
      const name = (r.scheme ?? "").trim();
      if (units === null || !name) continue;
      const s = schemeOf((r.folio ?? "").trim(), name, isin(r.isin));
      if (r.type === "opening") s.open += units;
      else s.close = (s.close ?? 0) + units;
    }
    const kept = [...folios.values()].map((f) => ({ ...f, schemes: f.schemes.filter((s) => s.transactions.length > 0) })).filter((f) => f.schemes.length > 0);
    if (kept.length === 0) throw new Error("The reader found no transactions it could use. Say more about the statement and try again.");
    const days = txns
      .map((r) => r.date)
      .filter((d) => DAY.test(d))
      .sort();
    const warnings = dropped > 0 ? [`I left out ${plural(dropped, "line")} the reader couldn't make sense of.`] : [];
    for (const f of kept)
      for (const s of f.schemes) {
        // The closing balance is the statement's own total, so the opening is whatever the transactions leave unexplained; a reader's guess at it is not trusted.
        if (s.close !== null) {
          const open = s.close - s.transactions.reduce((a, t) => a + (t.units ?? 0), 0);
          s.open = open > 0.001 ? Math.round(open * 1000) / 1000 : 0;
        }
        warnings.push(...reconcile(s));
      }
    return { type: "cams", about, st: { from: days[0], to: latest([...days, ...rows.filter((x) => x.type === "balance").map((x) => x.on)]), folios: kept, warnings } };
  }
  const holdings: DematHolding[] = [];
  for (const r of rows.filter((x) => x.type === "holding")) {
    const code = isin(r.isin);
    const quantity = num(r.quantity);
    if (!code || !quantity || !KINDS.has(r.kind)) {
      dropped++;
      continue;
    }
    const value = num(r.value);
    const price = num(r.price) ?? (value !== null ? value / quantity : 0);
    holdings.push({ isin: code, name: (r.name ?? "").trim() || code, kind: r.kind as HoldingKind, quantity, price, value: value ?? quantity * price, cost: num(r.cost) });
  }
  const to = latest(rows.filter((x) => x.type === "holding").map((x) => x.on));
  if (holdings.length === 0) throw new Error("The reader found nothing it could use. Holdings need an ISIN; say more about the statement and try again.");
  if (!to) throw new Error("The reader couldn't find the date these holdings are as of.");
  const warnings = dropped > 0 ? [`I left out ${plural(dropped, "holding")} without an ISIN or quantity.`] : [];
  return { type: "demat", about, st: { depository: null, from: null, to, holdings, warnings } };
}

/**
 * Checks a reader's work against the statement's own totals, and says what failed in words that carry no names or
 * numbers, so it can go back to the model as is. Null when every fund adds up.
 */
export function selfCheck(p: Parsed): string | null {
  if (p.type !== "cams") return null;
  const schemes = p.st.folios.flatMap((f) => f.schemes);
  const checked = schemes.filter((s) => s.close !== null);
  if (checked.length === 0) return `You returned no closing unit balance for any fund, so nothing can be checked. Return each fund's closing units as a "balance" row.`;
  const over = checked.filter((s) => s.open === 0 && s.transactions.reduce((a, t) => a + (t.units ?? 0), 0) - (s.close ?? 0) > TOL).length;
  if (over === 0) return null;
  return `For ${over} of ${checked.length} funds, the transactions you return add up to more units than the closing balance you return. Make sure each transaction is read once and not again from a gross, summary or repeated line, that units come from the units column and not an amount, and that units going out are negative.`;
}

export const asOf = (p: Parsed) => p.st.to as string;

export type Status = "match" | "adds" | "differs" | "missing" | "absent";

export interface Item {
  id: string;
  kind: HoldingKind;
  isin: string | null;
  name: string;
  statement: number | null;
  ebenezer: number;
  status: Status;
  label: string;
  adds: string;
  note?: string;
  rows: Record<string, string>[];
  on: boolean;
  // Stand-ins for trades the statement lacks, replaced by a later tradebook: "opening" if cost is unknown, "snapshot" if known.
  basis?: "opening" | "snapshot";
}

const TOL = 0.001;
const round = (n: number) => String(Math.round(n * 10000) / 10000);
const nameKey = (s: unknown) => cleanSchemeName(String(s ?? "")).toLowerCase();

// Mirrors the server's sale rule, so the totals here agree with what Ebenezer will count.
function netUnits(r: Record<string, string>): number {
  const action = r.action.toLowerCase();
  if (action === "dividend payout") return 0;
  const u = Number(r.units);
  return u < 0 || action === "redemption" || action === "switch out" ? -Math.abs(u) : Math.abs(u);
}

export function reviewCams(st: Statement, held: HeldOn[], rows: Row[]): Item[] {
  const groups = new Map<string, { isin: string | null; name: string; folio: string; close: number | null; open: number; nav: number | null; rows: Record<string, string>[] }>();
  for (const f of st.folios) {
    for (const s of f.schemes) {
      const key = s.isin ?? nameKey(s.name);
      const g = groups.get(key) ?? { isin: s.isin, name: s.name, folio: f.folio, close: null, open: 0, nav: s.nav, rows: [] };
      if (s.close !== null) g.close = (g.close ?? 0) + s.close;
      g.open += s.open;
      g.nav ??= s.nav;
      g.rows.push(...schemeRows(f, s));
      groups.set(key, g);
    }
  }
  const existing = rows.filter((r) => !r.basis).map((r) => r.data);
  // Units held only through stand-ins, which the import deletes once real transactions arrive for the same fund.
  const standIn = new Map<string, number>();
  for (const r of rows.filter((x) => x.basis)) {
    const isin = String(r.data.isin ?? "").toUpperCase();
    if (isin) standIn.set(isin, (standIn.get(isin) ?? 0) + netUnits(Object.fromEntries(Object.entries(r.data).map(([k, v]) => [k, String(v ?? "")]))));
  }
  const unused = [...existing];
  const funds = held.filter((h) => h.kind === "funds");
  const items: Item[] = [];
  for (const [key, g] of groups) {
    const missing = g.rows.filter((r) => {
      const at = unused.findIndex((e) => {
        if (String(e.date ?? "") !== r.date) return false;
        if (Math.abs(Math.abs(Number(e.units)) - Math.abs(Number(r.units))) > TOL) return false;
        const isin = String(e.isin ?? "").toUpperCase();
        return (!!isin && isin === r.isin) || nameKey(e.scheme) === nameKey(r.scheme);
      });
      if (at < 0) return true;
      unused.splice(at, 1);
      return false;
    });
    const ebenezer = funds.filter((h) => (g.isin ? h.isin.toUpperCase() === g.isin : !h.isin && nameKey(h.name) === key)).reduce((a, h) => a + h.quantity, 0);
    const n = missing.length;
    const replaced = n > 0 && g.isin ? (standIn.get(g.isin) ?? 0) : 0;
    const opening = n > 0 && g.isin && g.open > TOL && existing.every((e) => String(e.isin ?? "").toUpperCase() !== g.isin) ? g.open : 0;
    const after = ebenezer - replaced + opening + missing.reduce((a, r) => a + netUnits(r), 0);
    const gap = g.close === null ? 0 : g.close - after;
    let status: Status = n > 0 ? "adds" : "match";
    let label = n > 0 ? `Adds ${plural(n, "transaction")}` : "Matches";
    if (Math.abs(gap) > TOL) {
      status = "differs";
      label = n > 0 ? `Differs by ${qty(gap)} units after adding` : `Differs by ${qty(gap)} units`;
    }
    items.push({
      id: `cams:${key}`,
      kind: "funds",
      isin: g.isin,
      name: g.name,
      statement: g.close,
      ebenezer,
      status,
      label,
      adds: n > 0 ? plural(n, "transaction") : "Nothing",
      note: replaced ? `Replaces the ${qty(replaced)} units you had as one holding with their real transactions.` : undefined,
      rows: missing,
      on: n > 0,
    });
    // Units held before the statement's period start it as an opening balance, kept as a stand-in until older transactions arrive.
    if (opening && g.isin) {
      const nav = g.nav ?? 0;
      items.push({
        id: `open:${key}`,
        kind: "funds",
        isin: g.isin,
        name: g.name,
        statement: g.open,
        ebenezer: 0,
        status: "missing",
        label: "Opening balance",
        adds: `Opening position of ${qty(g.open)}`,
        note: `Held before ${showDate(st.from ?? "")}; counted at the statement's closing NAV, as it doesn't say what it cost.`,
        rows: [{ date: st.from ?? "", scheme: g.name, isin: g.isin, folio: g.folio, action: "Purchase", units: round(g.open), nav: round(nav), amount: round(g.open * nav) }],
        on: true,
        basis: "opening",
      });
    }
  }
  return items;
}

function position(kind: HoldingKind, on: string, h: { isin: string; name: string }, change: number, price: number, amount?: number): Record<string, string> {
  const out = change < 0;
  if (kind === "funds") {
    return { date: on, scheme: h.name, isin: h.isin, action: out ? "Redemption" : "Purchase", units: round(Math.abs(change)), nav: round(price), amount: round(amount ?? Math.abs(change) * price) };
  }
  return { date: on, isin: h.isin, action: out ? "Sell" : "Buy", quantity: round(Math.abs(change)), price: round(price) };
}

const isHoldingKind = (k: string): k is HoldingKind => k === "stocks" || k === "funds" || k === "bonds";

export function reviewDemat(st: DematStatement, held: HeldOn[]): { items: Item[]; unchecked: number } {
  const on = st.to as string;
  const byIsin = new Map<string, HeldOn[]>();
  for (const h of held) {
    if (!h.isin) continue;
    const k = h.isin.toUpperCase();
    byIsin.set(k, [...(byIsin.get(k) ?? []), h]);
  }
  const items = st.holdings.map((h: DematHolding): Item => {
    const mine = byIsin.get(h.isin) ?? [];
    const kind = mine.length > 0 && isHoldingKind(mine[0].kind) ? mine[0].kind : h.kind;
    const ebenezer = mine.reduce((a, x) => a + x.quantity, 0);
    const base = { id: `demat:${h.isin}`, kind, isin: h.isin, name: mine[0]?.name || h.name, statement: h.quantity, ebenezer };
    if (Math.abs(h.quantity - ebenezer) <= TOL) return { ...base, status: "match", label: "Matches", adds: "Nothing", rows: [], on: false };
    if (ebenezer === 0) {
      return {
        ...base,
        status: "missing",
        label: "Not in Ebenezer",
        adds: `Opening position of ${qty(h.quantity)}`,
        note: `Counted from ${showDate(on)} at that day's value; the statement has no purchase history.`,
        rows: [position(kind, on, h, h.quantity, h.price, h.cost ?? h.value)],
        on: true,
        basis: h.cost == null ? "opening" : "snapshot",
      };
    }
    const diff = h.quantity - ebenezer;
    return {
      ...base,
      status: "differs",
      label: `Differs: statement ${qty(h.quantity)}, Ebenezer ${qty(ebenezer)}`,
      adds: `${diff > 0 ? (kind === "funds" ? "Purchase" : "Buy") : kind === "funds" ? "Redemption" : "Sell"} of ${qty(Math.abs(diff))} to match`,
      rows: [position(kind, on, h, diff, h.price)],
      on: false,
      basis: "opening",
    };
  });

  const seen = new Set(st.holdings.map((h) => h.isin));
  const kinds = new Set(items.map((i) => i.kind));
  for (const [isin, mine] of byIsin) {
    const kind = mine[0].kind;
    if (seen.has(isin) || !isHoldingKind(kind) || !kinds.has(kind)) continue;
    const quantity = mine.reduce((a, x) => a + x.quantity, 0);
    const cost = mine.reduce((a, x) => a + x.cost, 0);
    items.push({
      id: `absent:${isin}`,
      kind,
      isin,
      name: mine[0].name || isin,
      statement: 0,
      ebenezer: quantity,
      status: "absent",
      label: "Not on the statement",
      adds: `${kind === "funds" ? "Redemption" : "Sell"} of ${qty(quantity)} to match`,
      note: "Priced at what it cost you, as the statement has no price for it.",
      rows: [position(kind, on, { isin, name: mine[0].name || isin }, -quantity, quantity > 0 ? cost / quantity : 0)],
      on: false,
      basis: "snapshot",
    });
  }
  const unchecked = held.filter((h) => !h.isin && isHoldingKind(h.kind) && kinds.has(h.kind)).length;
  return { items, unchecked };
}
