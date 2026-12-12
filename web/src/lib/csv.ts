import { amount } from "./format";
import type { Field } from "./api";

export interface Table {
  headers: string[];
  rows: string[][];
}

function delimiter(text: string): string {
  const line = text.split(/\r?\n/).find((l) => l.trim() !== "") ?? "";
  // A copied sheet is split by tabs, and its cells are free to hold commas: "Amount, INR" or 1,80,000.
  if (line.includes("\t")) return "\t";
  const counts = [",", ";", "|"].map((d) => [d, line.split(d).length] as const);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 1 ? counts[0][0] : ",";
}

// A quote opens a quoted cell only if the cell also closes: a later quote followed by the end of the cell. A stray one, like the
// inch mark in a pasted `"6 pipe`, is a letter; read as an opening, it would swallow every row after it into one cell.
function closes(text: string, open: number, d: string): boolean {
  for (let j = text.indexOf('"', open + 1); j >= 0; j = text.indexOf('"', j + 2)) {
    if (text[j + 1] === '"') continue;
    let k = j + 1;
    while (text[k] === " ") k++;
    return k >= text.length || text[k] === d || text[k] === "\n" || text[k] === "\r";
  }
  return false;
}

export function parseCSV(text: string): Table {
  const d = delimiter(text);
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
      } else {
        cell += c;
      }
      continue;
    }
    if (c === '"' && cell.trim() === "" && closes(text, i, d)) {
      quoted = true;
      cell = "";
    } else if (c === d) {
      row.push(cell.trim());
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell.trim());
      if (row.some((v) => v !== "")) out.push(row);
      row = [];
      cell = "";
    } else {
      cell += c;
    }
  }
  row.push(cell.trim());
  if (row.some((v) => v !== "")) out.push(row);
  if (out.length === 0) return { headers: [], rows: [] };
  const width = Math.max(...out.map((r) => r.length));
  const headers = out[0].map((h, i) => h.replace(/^﻿/, "") || `Column ${i + 1}`);
  while (headers.length < width) headers.push(`Column ${headers.length + 1}`);
  // Rows are keyed by header further on, so a name used twice would leave only its last column readable.
  const seen = new Map<string, number>();
  headers.forEach((h, i) => {
    const n = (seen.get(h) ?? 0) + 1;
    seen.set(h, n);
    if (n > 1) headers[i] = `${h} (${n})`;
  });
  return { headers, rows: out.slice(1).map((r) => headers.map((_, i) => r[i] ?? "")) };
}

const synonyms: Record<string, string[]> = {
  date: ["date", "trade date", "transaction date", "txn date", "order date", "bought on", "purchase date"],
  symbol: ["symbol", "ticker", "scrip", "stock", "nse code", "nse symbol", "trading symbol", "stock symbol", "code", "security"],
  isin: ["isin", "isin code"],
  action: ["action", "type", "buy/sell", "side", "transaction type", "trade type", "txn type", "b/s"],
  quantity: ["quantity", "qty", "shares", "no. of shares", "units held"],
  price: ["price", "rate", "trade price", "avg price", "average price", "buy price", "cost price", "nav"],
  charges: ["charges", "brokerage", "fees", "total charges", "taxes"],
  scheme: ["scheme", "scheme name", "fund", "fund name", "mutual fund"],
  folio: ["folio", "folio no", "folio number"],
  amount: ["amount", "value", "invested", "investment", "principal", "total", "total invested", "amount invested", "invested amount", "investment amount", "cost value"],
  units: ["units", "unit"],
  nav: ["nav", "price"],
  grams: ["grams", "weight", "gm", "gms", "weight (g)", "quantity", "qty", "quantity (gm)", "grams (g)"],
  bank: ["bank", "institution"],
  account: ["account", "account name", "account number"],
  balance: ["balance", "amount", "closing balance", "running balance", "available balance", "balance (inr)"],
  debit: ["debit", "withdrawal", "withdrawals", "withdrawal amt", "withdrawal amount", "debit amount", "dr"],
  description: ["description", "narration", "particulars", "details", "remarks", "transaction details"],
  rate: ["rate", "interest", "interest rate", "roi"],
  start: ["start", "start date", "open date", "deposit date", "value date"],
  maturity: ["maturity", "maturity date", "end date"],
  lender: ["lender", "bank"],
  principal: ["principal", "loan amount", "sanctioned amount", "amount borrowed", "disbursed amount"],
  outstanding: ["outstanding", "principal outstanding", "balance", "closing balance", "outstanding principal"],
  emi: ["emi", "emi amount", "instalment", "installment", "monthly emi"],
  monthly_payment: ["you pay monthly", "monthly payment", "paying monthly", "paid monthly", "actual emi"],
  item: ["what", "item", "merchant", "payee", "description", "narration", "details", "title", "name"],
  category: ["category", "tag", "type of expense", "expense type", "head"],
  paid_with: ["paid from", "paid with", "payment mode", "payment method", "mode", "paid via", "account", "wallet", "source"],
  note: ["note", "notes", "remarks", "memo", "comment"],
};

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[_\-.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const DATEISH = /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}|[a-z]{3}/i;

// A name can mislead, like a sip_date column holding the day of the month, so a guess must also fit the column's first values.
function fits(field: Field, values: string[]): boolean {
  const seen = values.filter((v) => v.trim()).slice(0, 10);
  if (seen.length === 0) return true;
  // A figure counts however it is written: 1,450.50, ₹2,000, (45) or 7.1%.
  const ok =
    field.type === "date" ? (v: string) => DATEISH.test(v.trim()) : ["money", "number", "percent"].includes(field.type) ? (v: string) => amount(v.replace(/[%()+-]/g, "")) !== null : () => true;
  return seen.filter(ok).length * 2 > seen.length;
}

export function guessMapping(headers: string[], fields: Field[], sample?: (header: string) => string[]): Record<string, string> {
  const used = new Set<string>();
  const out: Record<string, string> = {};
  const tests: [number, (n: string, h: string) => boolean][] = [
    [3, (n, h) => n === h],
    [2, (n, h) => n.length > 2 && (h.startsWith(n) || h.endsWith(n))],
    [1, (n, h) => n.length > 3 && h.includes(n)],
  ];
  // The field's own name outranks a synonym, so a statement's Balance beats its Amount even when Amount comes first.
  const rank = (field: Field, header: string, pass: number): number => {
    const h = norm(header);
    const names = [norm(field.key), norm(field.label), ...(synonyms[field.key] ?? [])];
    const test = tests.find(([p]) => p === pass)![1];
    const best = names.findIndex((n) => test(n, h));
    const higher = tests.filter(([p]) => p > pass).some(([, t]) => names.some((n) => t(n, h)));
    return best < 0 || higher ? Infinity : best;
  };
  for (const pass of [3, 2, 1]) {
    for (const f of fields) {
      if (out[f.key]) continue;
      const ranked = headers.filter((h) => !used.has(h) && rank(f, h, pass) < Infinity && (!sample || fits(f, sample(h)))).sort((a, b) => rank(f, a, pass) - rank(f, b, pass));
      const hit = ranked[0];
      if (hit) {
        out[f.key] = hit;
        used.add(hit);
      }
    }
  }
  return out;
}

export function applyMapping(table: Table, mapping: Record<string, string>): Record<string, string>[] {
  const index = Object.fromEntries(table.headers.map((h, i) => [h, i]));
  return table.rows.map((r) => {
    const o: Record<string, string> = {};
    for (const [field, header] of Object.entries(mapping)) {
      if (header && index[header] !== undefined) o[field] = r[index[header]];
    }
    return o;
  });
}
