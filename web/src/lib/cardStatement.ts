import type { Line, Page } from "./cas";

export interface CardStatement {
  bank?: string;
  name?: string;
  network?: string;
  on?: string;
  due?: string;
  balance?: number;
  limit?: number;
  spends: { date: string; description: string; amount: number }[];
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DATE = String.raw`\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{1,2}[\s/.-]*[A-Za-z]{3,9}[\s/.,-]*\d{2,4}|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}`;
const AMOUNT = String.raw`\d[\d,]*\.\d{2}|\d{1,3}(?:,\d{2,3})+|\d{4,}`;

// Indian statements write the day first, so 03/04/2026 is 3 April.
function day(s: string): string | undefined {
  const iso = (y: number, m: number, d: number) => {
    if (y < 100) y += 2000;
    const t = new Date(Date.UTC(y, m - 1, d));
    return m >= 1 && m <= 12 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : undefined;
  };
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(s);
  if (m) return iso(+m[3], +m[2], +m[1]);
  m = /^(\d{1,2})[\s/.-]*([A-Za-z]{3})[A-Za-z]*[\s/.,-]*(\d{2,4})$/.exec(s);
  if (m) return iso(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]);
  m = /^([A-Za-z]{3})[A-Za-z]*\s+(\d{1,2}),?\s+(\d{4})$/.exec(s);
  return m ? iso(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2]) : undefined;
}

const amount = (s: string) => Number(s.replace(/,/g, ""));

// "skip" labels are matched only so their amounts are not taken for the total or the limit beside them.
const LABELS: [key: "on" | "due" | "balance" | "skip" | "limit", kind: "date" | "amount", re: RegExp][] = [
  ["due", "date", /(payment\s+)?due\s+(date|by|on)|pay(ment)?\s+by/i],
  ["on", "date", /statement\s+(generation\s+)?date|statement\s+period.*?\bto\b|closing\s+date/i],
  ["skip", "amount", /min(imum)?\.?\s+(amount\s+|payment\s+)?due|minimum\s+payment/i],
  ["balance", "amount", /total\s+(amount\s+|payment\s+)?dues?|closing\s+balance|new\s+balance|total\s+outstanding/i],
  ["skip", "amount", /(available|cash)\s+(credit\s+)?limit/i],
  ["limit", "amount", /(?<!(available|cash)\s+)(total\s+)?credit\s+limit/i],
];

const ISSUERS: [string, RegExp][] = [
  ["American Express", /american\s+express|\bamex\b/i],
  ["HDFC Bank", /\bhdfc\b/i],
  ["ICICI Bank", /\bicici\b/i],
  ["SBI Card", /\bsbi\b|state\s+bank\s+of\s+india/i],
  ["Axis Bank", /\baxis\b/i],
  ["Kotak Mahindra Bank", /\bkotak\b/i],
  ["IndusInd Bank", /\bindusind\b/i],
  ["IDFC FIRST Bank", /\bidfc\b/i],
  ["Yes Bank", /\byes\s+bank\b/i],
  ["RBL Bank", /\brbl\b/i],
  ["AU Small Finance Bank", /\bau\s+(small\s+finance\s+)?bank\b/i],
  ["Federal Bank", /\bfederal\s+bank\b/i],
  ["Standard Chartered", /standard\s+chartered/i],
  ["HSBC", /\bhsbc\b/i],
  ["Citibank", /\bciti(bank)?\b/i],
  ["Bank of Baroda", /bank\s+of\s+baroda|\bbob\s*card/i],
];
const NETWORKS: [string, RegExp][] = [
  ["amex", /american\s+express|\bamex\b/i],
  ["visa", /\bvisa\b/i],
  ["mastercard", /master\s?card/i],
  ["rupay", /\brupay\b/i],
  ["diners", /\bdiners\b/i],
];
// Words that sit before "card" without being the card's name, as in "Primary Card" or "Your Credit Card Statement".
const NOT_A_NAME =
  /\b(primary|add-?on|supplementary|your|the|this|new|dear|statement|of|for|account|number|no|bank|limited|ltd|member(ship)?|lost|stolen|block(ed)?|virtual|physical|total|on|cash)\b/gi;

function cardName(lines: string[], issuer?: RegExp): string | undefined {
  for (const text of lines.slice(0, 60)) {
    const m = /^(.*?)\s*\b(?:(?:credit|charge)\s+)?card\b/i.exec(text);
    if (!m) continue;
    let name = m[1].replace(/[®™©℠]/g, "").replace(/(?<=[a-z])(SM|TM)\b/g, "");
    if (issuer) name = name.replace(new RegExp(issuer.source, "gi"), "");
    name = name.replace(NOT_A_NAME, "").replace(/\s+/g, " ").trim();
    if (/^[A-Za-z][A-Za-z0-9+ ]{1,39}$/.test(name) && name.split(" ").length <= 4) return name;
  }
  return undefined;
}

// Where each letter of a line sits across the page, by its place in the text; null when the line carries no positions.
function across(line: Line): ((at: number, end: number) => number) | null {
  const xs = [...line.glyphs].sort((a, b) => a.x0 - b.x0);
  if (xs.length === 0 || xs.length !== line.text.replace(/\s/g, "").length) return null;
  const nth = (i: number) => xs[Math.min(xs.length - 1, line.text.slice(0, i).replace(/\s/g, "").length)];
  return (at, end) => (nth(at).x0 + nth(Math.max(at, end - 1)).x1) / 2;
}

const all = (text: string, pattern: string) =>
  [...text.matchAll(new RegExp(`(?<![\\w.])(?:${pattern})(?![\\w])`, "g"))].map((m) => ({ at: m.index, text: m[0], credit: /^\s*cr\b/i.test(text.slice(m.index + m[0].length)) }));

/**
 * shortcut: knows the larger Indian issuers by name and follows the labels most Indian issuers print, and a table whose labels sit a line above their values; a layout it misses leaves the field unset for the person to type, so move to a model-written reader if that proves common.
 */
export function readCardStatement(pages: Page[]): CardStatement {
  const rows = pages.flat();
  const lines = rows.map((l) => l.text);
  const out: CardStatement = { spends: [] };
  const found: Partial<Record<(typeof LABELS)[number][0], string>> = {};
  lines.forEach((text, i) => {
    const here = LABELS.flatMap(([key, kind, re]) => {
      const m = re.exec(text);
      return m ? [{ key, kind, at: m.index, end: m.index + m[0].length }] : [];
    }).sort((a, b) => a.at - b.at);
    for (const kind of ["date", "amount"] as const) {
      const labels = here.filter((l) => l.kind === kind);
      if (labels.length === 0) continue;
      const pattern = kind === "date" ? DATE : AMOUNT;
      const strip = (t: string) => (kind === "amount" ? t.replace(new RegExp(DATE, "g"), (d) => " ".repeat(d.length)) : t);
      const inline = all(strip(text), pattern).filter((v) => v.at >= labels[0].end);
      // Values on the label's own line follow their label. Otherwise they sit under it, a line or two down: each label takes the value
      // beneath it, as a table has columns this reader has no label for; without positions they are taken in the labels' order.
      const below = [rows[i + 1], rows[i + 2]].find((r) => r && all(strip(r.text), pattern).length > 0);
      const under = below ? all(strip(below.text), pattern) : [];
      const [lx, vx] = [across(rows[i]), below ? across(below) : null];
      const beneath = (l: (typeof labels)[number]) => {
        const x = lx!(l.at, l.end);
        const reach = Math.max(40, Math.abs(lx!(l.end - 1, l.end) - lx!(l.at, l.at + 1)));
        const near = under.map((v) => ({ v, d: Math.abs(vx!(v.at, v.at + v.text.length) - x) })).sort((a, b) => a.d - b.d)[0];
        return near && near.d <= reach ? near.v : undefined;
      };
      const values = inline.length > 0 ? labels.map((l, n) => inline.find((v) => v.at >= l.end && (n === labels.length - 1 || v.at < labels[n + 1].at))) : lx && vx ? labels.map(beneath) : under;
      labels.forEach((l, n) => {
        const v = values[n];
        // A total marked Cr is money the bank owes the person, so nothing is due.
        if (v && !found[l.key]) found[l.key] = l.key === "balance" && v.credit ? "0" : v.text;
      });
    }
  });
  const whole = lines.join("\n");
  const issuer = ISSUERS.find(([, re]) => re.test(whole));
  if (issuer) out.bank = issuer[0];
  out.name = cardName(lines, issuer?.[1]);
  if (!out.name) delete out.name;
  const network = NETWORKS.find(([, re]) => re.test(whole));
  if (network) out.network = network[0];
  if (found.on) out.on = day(found.on);
  if (found.due) out.due = day(found.due);
  if (found.balance) out.balance = amount(found.balance);
  if (found.limit) out.limit = amount(found.limit);

  const row = new RegExp(`^(${DATE})\\s+(.+?)\\s+(?:₹|Rs\\.?|INR)?\\s*([+-])?\\s*(\\d[\\d,]*\\.\\d{2})\\s*(cr|dr|c|d)?$`, "i");
  for (const text of lines) {
    const m = row.exec(text.trim());
    const date = m && day(m[1]);
    // A credit is a payment or refund, which the card's own figures already hold; not every issuer marks one with Cr.
    if (!m || !date || m[3] || /^c/i.test(m[5] ?? "") || /payment\s+received|refund|revers(al|ed)|cash\s?back/i.test(m[2])) continue;
    const description = m[2].replace(/^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\s+/, "").trim();
    // A row of dates and totals with no words is the statement's summary, not a spend.
    if (/[A-Za-z]/.test(description)) out.spends.push({ date, description, amount: amount(m[4]) });
  }
  return out;
}

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[®™©℠]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const nameWords = (s: string) =>
  words(s)
    .replace(/\b(credit|charge|card|cards)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** All of a statement's text in plain lower-case words, for finding a card's name in it. */
export const statementWords = (pages: Page[]) =>
  ` ${words(
    pages
      .flat()
      .map((l) => l.text)
      .join(" "),
  )} `;

export interface CardMatch<C> {
  card: C | null;
  // The cards to ask about when the statement does not settle it; empty when it does.
  among: C[];
}

/**
 * Finds which saved card a statement is for. A card whose name is written in the statement wins, the longest name first, so
 * "Platinum Reserve" is never taken for "Platinum". Where the statement names a card that only starts like a saved one, or the
 * bank has several cards and none is named, it is not guessed: the person is asked.
 */
export function matchCard<C extends { bank: string; name: string }>(st: CardStatement, text: string, cards: C[]): CardMatch<C> {
  const ofBank = cards.filter((c) => st.bank && words(c.bank) === words(st.bank));
  if (ofBank.length === 0) return { card: null, among: [] };
  const read = nameWords(st.name ?? "");
  const named = ofBank
    .filter((c) => nameWords(c.name) && new RegExp(` ${nameWords(c.name).replace(/ /g, " (?:sm |tm )?")}(?:sm|tm)? `).test(text))
    .sort((a, b) => nameWords(b.name).length - nameWords(a.name).length);
  const best = named.length === 1 || (named.length > 1 && nameWords(named[1].name).length < nameWords(named[0].name).length) ? named[0] : undefined;
  const exact = read ? ofBank.find((c) => nameWords(c.name) === read) : undefined;
  if (best && exact && best !== exact) return { card: null, among: [exact, best] };
  // "Platinum Reserve" read where only "Platinum" is saved may be that card or a new one.
  if (best) return read.startsWith(`${nameWords(best.name)} `) ? { card: null, among: [best] } : { card: best, among: [] };
  if (exact) return { card: exact, among: [] };
  if (ofBank.length === 1 && !read) return { card: ofBank[0], among: [] };
  return { card: null, among: ofBank };
}

const cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export const spendsCsv = (st: CardStatement, paidFrom: string) =>
  ["Date,What,Amount,Paid from", ...st.spends.map((s) => [s.date, cell(s.description), String(s.amount), cell(paidFrom)].join(","))].join("\n");
