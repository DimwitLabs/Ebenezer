import type { Field } from "./api";
import { toNumber } from "./format";

type Row = Record<string, string>;

// What a tradebook or statement writes for the way a row went; a column of these makes a file a history rather than a list of what is held.
export const SIDE = /^(b|s|buy|sell|bought|sold|purchase|redemption|redeem|sip|switch[ -]?(in|out)|dividend (reinvest|payout))$/i;
const SOLD = /^(s|sell|sold|redemption|redeem|switch[ -]?out)$/i;
const STATEMENT = /debit|credit|withdrawal|deposit|narration|particulars|description|cheque|chq|ref|txn|transaction/i;

export const sides = (values: string[]) => {
  const seen = values.map((v) => v.trim()).filter(Boolean);
  return seen.length > 0 && seen.filter((v) => SIDE.test(v)).length * 2 > seen.length;
};

const num = (v: string | undefined) => toNumber(v ?? "") ?? 0;

// A statement can run either way; its newest row is the last of the latest date, read in the file's own direction.
function newest(rows: Row[]): Row | undefined {
  if (rows.length === 0) return undefined;
  const late = rows.reduce((d, r) => ((r.date ?? "") > d ? (r.date ?? "") : d), "");
  const onLate = rows.filter((r) => (r.date ?? "") === late);
  const rising = (rows[0].date ?? "") <= (rows[rows.length - 1].date ?? "");
  return rising ? onLate[onLate.length - 1] : onLate[0];
}

/** How a section that keeps one row per thing held reads a file of what happened instead, and folds it into those rows. */
export interface History {
  /** Asked once for the whole file, because a statement names its account only in its header. */
  name?: Field;
  /** The fields to match while reading the history, in place of the section's own. */
  fields: (own: Field[]) => Field[];
  /** True when the file's columns or values say it is a history; `action` holds the column matched to a buy or sell. */
  looks: (headers: string[], action: string[]) => boolean;
  fold: (rows: Row[], name: string) => Row[];
  /** What the file was read as, said before the rows are tidied, so it names no figures that tidying could change. */
  said: string;
  /** What a plain list of this section is read as. */
  held: string;
  flip: string;
  /** Values set on every row a history's columns leave blank, each with how the column map says so. */
  fill?: Record<string, [string, string]>;
  /** Spends a statement's debits would become, for an Expenses import the person opts into. */
  debits?: (rows: Row[]) => Row[];
}

const day: Field = { key: "date", label: "Date", type: "date", required: true, example: "2026-09-30" };
const description: Field = { key: "description", label: "Description", type: "text", example: "UPI/Swiggy" };

const gold: History = {
  fields: (own) => [
    ...own.map((f) => (f.key === "bought_on" ? { ...f, label: "Date" } : f.key === "cost" ? { ...f, label: "Amount" } : f)),
    { key: "action", label: "Action", type: "choice", required: true, choices: ["Buy", "Sell"] },
  ],
  looks: (_, action) => sides(action),
  // A gold app's history names no item and no purity; what it sells is 24K, held as one lot.
  fill: { item: ["Digital gold", "Digital gold, every row"], metal: ["Gold 24K", "Gold 24K, every row"] },
  fold: (rows) => {
    const held = new Map<string, { item: string; metal: string; grams: number; cost: number; first: string }>();
    for (const r of [...rows].sort((a, b) => (a.bought_on ?? "").localeCompare(b.bought_on ?? ""))) {
      const item = r.item?.trim() || "Digital gold";
      const key = `${item}\u0000${r.metal ?? ""}`;
      const h = held.get(key) ?? { item, metal: r.metal ?? "", grams: 0, cost: 0, first: r.bought_on ?? "" };
      const g = num(r.grams);
      if (SOLD.test((r.action ?? "").trim())) {
        const avg = h.grams > 0 ? h.cost / h.grams : 0;
        h.cost -= avg * Math.min(g, h.grams);
        h.grams -= g;
      } else {
        h.grams += g;
        h.cost += num(r.cost);
      }
      held.set(key, h);
    }
    return [...held.values()]
      .filter((h) => h.grams > 0.0005)
      .map((h) => ({ item: h.item, metal: h.metal, grams: String(Math.round(h.grams * 1000) / 1000), bought_on: h.first, cost: String(Math.round(h.cost * 100) / 100) }));
  },
  said: "Buys and sells; I'll net them to the grams you still hold, at what those cost on average.",
  held: "Each row is something you hold, kept as it is.",
  flip: "Treat as buys and sells instead",
};

const savings: History = {
  name: { key: "account", label: "Account", type: "text", required: true, example: "HDFC savings" },
  fields: (own) => [day, description, { key: "debit", label: "Withdrawal", type: "money", example: "486" }, ...own.filter((f) => f.key !== "account" && f.key !== "as_of")],
  looks: (headers) => headers.filter((h) => STATEMENT.test(h)).length >= 2,
  fold: (rows, name) => {
    const last = newest(rows);
    return last ? [{ account: name, balance: last.balance ?? "", as_of: last.date ?? "", ...(last.rate ? { rate: last.rate } : {}) }] : [];
  },
  said: "A statement with a running balance; I'll keep only the newest balance.",
  held: "Each row is a balance, kept as it is.",
  flip: "Treat as a statement instead",
  debits: (rows) => rows.filter((r) => num(r.debit) > 0).map((r) => ({ date: r.date ?? "", item: r.description?.trim() || "Bank withdrawal", amount: String(num(r.debit)) })),
};

const loans: History = {
  name: { key: "lender", label: "Lender", type: "text", required: true, example: "HDFC home loan" },
  fields: (own) => [day, description, ...own.filter((f) => f.key !== "lender")],
  looks: (headers) => headers.filter((h) => STATEMENT.test(h)).length >= 2,
  fold: (rows, name) => {
    const last = newest(rows);
    return last ? [{ lender: name, outstanding: last.outstanding ?? "", ...(last.rate ? { rate: last.rate } : {}), ...(last.emi ? { emi: last.emi } : {}) }] : [];
  },
  said: "A loan statement; I'll keep only the newest outstanding.",
  held: "Each row is a loan, kept as it is.",
  flip: "Treat as a statement instead",
};

export const HISTORIES: Record<string, History> = { gold, savings, loans };
