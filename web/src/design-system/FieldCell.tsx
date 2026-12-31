import type { Field } from "../lib/api";
import { date, qty, short, toNumber } from "../lib/format";
import { TEXT } from "../lib/rows";
import { Middle } from "./Middle";

type Data = Record<string, unknown>;

const decimal = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const IN = new Set(["buy", "purchase", "switch in", "dividend reinvest"]);
const OUT = new Set(["sell", "redemption", "switch out", "dividend payout"]);

// Identifiers read as part of the name beside them, so they ride under it rather than taking a column each.
const UNDER: Record<string, string[]> = { symbol: ["isin"], scheme: ["isin", "folio"], bank: ["account"], property: ["city"], policy: ["insurer"], cost: ["rate_then"] };
const PREFIX: Record<string, string> = { folio: "Folio ", rate_then: "Metal then ₹" };

export const align = (f: Field) => (TEXT.has(f.type) ? "l" : "num");

const riders = (field: Field, fields: Field[]) => (UNDER[field.key] ?? []).filter((k) => fields.some((f) => f.key === k));

export function shownFields(fields: Field[]): Field[] {
  const under = new Set(fields.flatMap((f) => riders(f, fields)));
  return fields.filter((f) => !under.has(f.key));
}

function until(iso: string): string | null {
  const days = Math.round((Date.parse(iso) - Date.now()) / 86_400_000);
  if (!(days > 0)) return null;
  if (days < 60) return `in ${days} ${days === 1 ? "day" : "days"}`;
  const months = Math.round(days / 30.44);
  return months < 24 ? `in ${months} months` : `in ${Math.round(months / 12)} years`;
}

// Months of payments left on a reducing balance: n = −log(1 − rP/E) / log(1 + r), with r the monthly rate; Infinity when E never covers the interest.
function months(row: Data, pay: number): number | null {
  const p = toNumber(String(row.outstanding ?? ""));
  const r = (toNumber(String(row.rate ?? "")) ?? 0) / 1200;
  if (!p || !pay) return null;
  return r > 0 ? (r * p < pay ? Math.ceil(-Math.log(1 - (r * p) / pay) / Math.log(1 + r)) : Infinity) : Math.ceil(p / pay);
}

// The whole of what a payment repays, month by month, so the last, smaller payment counts as what it is.
function repaid(row: Data, pay: number): number {
  let left = toNumber(String(row.outstanding ?? "")) ?? 0;
  const r = (toNumber(String(row.rate ?? "")) ?? 0) / 1200;
  let total = 0;
  for (let i = 0; left > 0.5 && i < 1200; i++) {
    const due = left * (1 + r);
    total += Math.min(pay, due);
    left = due - pay;
  }
  return total;
}

const span = (m: number) => (m < 36 ? `${m} ${m === 1 ? "month" : "months"}` : `${Math.round(m / 12)} years`);

function monthsLeft(row: Data): string | null {
  const m = months(row, toNumber(String(row.emi ?? "")) ?? 0);
  if (m === null) return null;
  return Number.isFinite(m) ? `about ${span(m)} left` : "doesn't cover the interest";
}

// Paying over the EMI ends the loan sooner; what it saves is all the EMIs would repay less all the bigger payments do, on the same balance.
function sooner(row: Data): string | null {
  const emi = toNumber(String(row.emi ?? "")) ?? 0;
  const paid = toNumber(String(row.monthly_payment ?? "")) ?? 0;
  const m = months(row, paid);
  if (m === null) return null;
  if (!Number.isFinite(m)) return "doesn't cover the interest";
  const left = `about ${span(m)} left`;
  const atEmi = months(row, emi);
  if (paid <= emi || atEmi === null || !Number.isFinite(atEmi) || atEmi <= m) return left;
  const saved = repaid(row, emi) - repaid(row, paid);
  // The EMI beside it already says how long it would take, so this says only what paying more saves.
  return saved > 0 ? `${left}, saving ${short(saved)}` : left;
}

function repaidShare(row: Data): string | null {
  const principal = toNumber(String(row.principal ?? ""));
  const owed = toNumber(String(row.outstanding ?? ""));
  if (!principal || owed === null || owed > principal) return null;
  return `${short(principal - owed)} of ${short(principal)} repaid, ${Math.round(((principal - owed) / principal) * 100)}%`;
}

function perGram(row: Data): string | null {
  const cost = toNumber(String(row.cost ?? ""));
  const grams = toNumber(String(row.grams ?? ""));
  return cost && grams ? `${rupees(cost / grams)}/g` : null;
}

const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

// What the rate means in money: interest a balance earns in a year, or a loan costs this month.
function interest(row: Data): string | null {
  const rate = toNumber(String(row.rate ?? ""));
  const balance = toNumber(String(row.balance ?? ""));
  const owed = toNumber(String(row.outstanding ?? ""));
  if (!rate) return null;
  if (balance) return `${rupees((balance * rate) / 100)} a year`;
  if (owed) return `${rupees((owed * rate) / 1200)} this month`;
  return null;
}

function main(field: Field, raw: string) {
  const n = toNumber(raw);
  switch (field.type) {
    case "date":
      // Only a stored ISO date is safe to reformat; a file's 02-07-2024 could be either month.
      return /^\d{4}-\d{2}-\d{2}/.test(raw) ? date(raw) : raw;
    case "money":
      return n === null ? raw : decimal.format(n);
    case "number":
      return n === null ? raw : qty(n);
    case "percent":
      return n === null ? raw : `${qty(n)}%`;
    case "choice": {
      // Every choice is a pill; colour is kept for which way money moved, so only an action is ever green or red.
      const v = raw.toLowerCase();
      const tone = field.key === "action" ? (IN.has(v) ? " in" : OUT.has(v) ? " out" : "") : "";
      return (
        <span className={`act${tone}`}>
          {field.key === "metal" && <span className={`metal ${v.startsWith("silver") ? "silver" : "gold"}`} aria-hidden="true" />}
          {raw}
        </span>
      );
    }
    default:
      return (
        <span className="nm">
          <Middle text={raw} />
        </span>
      );
  }
}

export function FieldValue({ field, row, fields }: { field: Field; row: Data; fields: Field[] }) {
  const raw = String(row[field.key] ?? "");
  const details = riders(field, fields)
    .map((k) => (row[k] ? `${PREFIX[k] ?? ""}${row[k]}` : ""))
    .filter(Boolean);
  // An empty cell still shows what rides under it, such as the metal's rate that day beside a price nobody remembers.
  if (!raw) return details.length > 0 ? <span className="sm">{details.join(" · ")}</span> : <span className="none">—</span>;
  const derived =
    field.type === "date" && /^\d{4}-\d{2}-\d{2}/.test(raw)
      ? until(raw)
      : field.key === "emi"
        ? monthsLeft(row)
        : field.key === "monthly_payment"
          ? sooner(row)
          : field.key === "outstanding"
            ? repaidShare(row)
            : field.key === "cost"
              ? perGram(row)
              : field.key === "rate"
                ? interest(row)
                : null;
  const sub = [...details, ...(derived ? [derived] : [])].join(" · ");
  return (
    <>
      {main(field, raw)}
      {sub && (
        <>
          {" "}
          <span className="sm">{sub}</span>
        </>
      )}
    </>
  );
}
