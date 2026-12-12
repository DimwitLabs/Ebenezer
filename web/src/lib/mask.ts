// Words a statement uses for its layout. Anything else could name the person, where they live or what they hold, so it is disguised.
const KEPT = new Set(
  `a an and as at by for from in into of on or per the to via with no not yes
  account accounts address advisor allotment amc amount amounts annual applicable arn as asset assets at average
  balance bank beneficiary bond bonds bonus broker brokerage buy
  cagr cap capital cash category cess charge charges client closing code commission company consolidated contact contract corporate cost credit current customer
  date dated day days debit debt demat deposit depository description details direct distributor dividend dp duty
  email entry equity exchange exit
  fee fees flexi folio folios fund funds
  gain gains gift gilt gold govt government grand growth gst
  hold holder holders holding holdings hybrid
  id idcw income index info information instalment investment investor invested isin issuer
  joint large ledger liquid load loss
  market maturity mid mobile mode month mutual
  name nav net no nominee nominees number
  open opening option order
  page paid pan payment payout period phone plan portfolio price principal purchase
  quantity rate realised realized redemption regular reinvest reinvestment registrar remarks reversal rta
  scheme schemes scrip sell settlement sip small stamp statement stt sub subtotal summary switch systematic
  tax tds total totals trade trades transaction transactions transfer type
  unit units unrealised unrealized valuation value
  withdrawal xirr year
  jan feb mar apr may jun jul aug sep sept oct nov dec
  january february march april june july august september october november december
  cr dr inr rs nsdl cdsl cams kfintech kfin nse bse`.split(/\s+/),
);

const scramble = (d: string) => (d === "0" ? "0" : String(1 + Math.floor(Math.random() * 9)));

// Every word that is not layout vocabulary goes through the two swaps, one for a letter and one for a digit.
const disguise = (line: string, letter: (c: string) => string, digit: (d: string) => string) =>
  line.replace(/[\p{L}\p{M}\p{N}]+/gu, (w) => (KEPT.has(w.toLowerCase()) ? w : w.replace(/[\p{L}\p{M}]/gu, letter).replace(/\p{N}/gu, digit)));

/**
 * Disguises a statement line for the model: unknown words keep their case and length as X and x (scripts without case, like Devanagari, become x), and every digit
 * but 0 becomes a random one, so dates, amounts and codes keep their shape but say nothing true.
 */
export function mask(line: string): string {
  return disguise(line, (c) => (/\p{Lu}/u.test(c) ? "X" : "x"), scramble);
}

type Cells = Record<string, string>;

// A generator seeded from the text itself, so the same cell is always made up the same way and a preview never flickers.
function seeded(text: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const DAY = "(\\d{1,2})";
const SEP = "([-/. ])";
const NAMED = "([A-Za-z]{3,9})";
const DATES: [RegExp, string][] = [
  [new RegExp(`^(\\d{4})${SEP}(\\d{1,2})${SEP}${DAY}`), "y.m.d"],
  [new RegExp(`^${DAY}${SEP}(\\d{1,2})${SEP}(\\d{4}|\\d{2})(?!\\d)`), "d.m.y"],
  [new RegExp(`^${DAY}${SEP}${NAMED}([-/. ,]+)(\\d{4}|\\d{2})(?!\\d)`), "d.M.y"],
  [new RegExp(`^${NAMED}( )${DAY}(,? )(\\d{4})`), "M.d.y"],
];

const padded = (n: number, like: string) => String(n).padStart(like.length, "0");
const cased = (word: string, like: string) => (like === like.toUpperCase() ? word.toUpperCase() : like === like.toLowerCase() ? word : word[0].toUpperCase() + word.slice(1));

/**
 * Another date written the same way: same order, separators, padding and month style. A day past the 12th stays past it, so a
 * sample that proves which number is the month still does.
 */
function otherDate(value: string, rnd: () => number): string | null {
  for (const [re, order] of DATES) {
    const m = re.exec(value);
    // Only a time may follow; anything else makes this a sentence that starts with a date, and it is disguised as words.
    if (!m || !/^([T ]\d{1,2}:\d{2}(:\d{2})?(\.\d+)?\s*([AP]M|Z|[+-]\d{2}:?\d{2})?)?\s*$/i.test(value.slice(m[0].length))) continue;
    const at = Object.fromEntries(order.split(".").map((part, i) => [part, i * 2 + 1])) as Record<string, number>;
    const name = at.M ? m[at.M] : "";
    if (name && !MONTHS.some((mo) => mo === name.toLowerCase() || mo.slice(0, 3) === name.toLowerCase())) continue;
    const out = m.slice(1);
    const day = Number(m[at.d]);
    const month = Math.floor(rnd() * 12);
    out[at.d - 1] = padded(day > 12 ? 13 + Math.floor(rnd() * 16) : 1 + ((day + Math.floor(rnd() * 11)) % 12), m[at.d]);
    if (at.M) out[at.M - 1] = cased(name.length === 3 ? MONTHS[month].slice(0, 3) : MONTHS[month], name);
    else out[at.m - 1] = padded(Number(m[at.m]) > 12 ? 13 + Math.floor(rnd() * 16) : month + 1, m[at.m]);
    const year = m[at.y];
    out[at.y - 1] = padded((Number(year) + (year.length === 2 ? 100 : 0) - 1 - Math.floor(rnd() * 3)) % (year.length === 2 ? 100 : 10000), year);
    return out.join("") + value.slice(m[0].length);
  }
  return null;
}

const VOWELS = "aeiou";
const CONSONANTS = "bcdfghjklmnpqrstvwxyz";

/**
 * A made-up cell with the shape of a real one, for the sample rows a model writes a tidy script from. Layout words stay, as in `mask`. Other
 * letters become other letters, keeping case, length and where the vowels fall, so a name still reads as a name; every digit but 0 becomes a
 * different digit, so separators, signs, decimals and currency marks stay where they were; a date becomes another date in the same format.
 * The same cell always comes out the same.
 */
export function madeUp(value: string): string {
  if (!value.trim()) return value;
  const rnd = seeded(value);
  const lead = /^\s*/.exec(value)![0];
  const date = otherDate(value.slice(lead.length), rnd);
  if (date !== null) return lead + date;
  const letter = (c: string) => {
    const low = c.toLowerCase();
    // A script without case has no shape to keep beyond its length.
    if (low === c.toUpperCase()) return "x";
    const set = VOWELS.includes(low) ? VOWELS : CONSONANTS;
    const to = set[(Math.max(set.indexOf(low), 0) + 1 + Math.floor(rnd() * (set.length - 1))) % set.length];
    return c === low ? to : to.toUpperCase();
  };
  const digit = (d: string) => (/[1-9]/.test(d) ? String(((Number(d) + Math.floor(rnd() * 8)) % 9) + 1) : d === "0" ? "0" : String(1 + Math.floor(rnd() * 9)));
  return disguise(value, letter, digit);
}

/** The rows to show a model, three at most: a usual one, each kind of trouble, a totals line and one with a gap, so it sees the file's variety. */
export function pickSample(raw: Cells[], problems: string[][]): number[] {
  const headers = Object.keys(raw[0] ?? {});
  const filled = (r: Cells) => headers.filter((h) => (r[h] ?? "").trim()).length;
  const usual = headers.filter((h) => raw.filter((r) => (r[h] ?? "").trim()).length * 2 > raw.length);
  const total = (r: Cells) => headers.some((h) => /^\s*(grand\s+|sub[\s-]?)?totals?\b/i.test(r[h] ?? ""));
  const order = raw.map((_, i) => i);
  const sound = order.filter((i) => !problems[i]?.length && !total(raw[i]));
  const typical = sound.reduce<number | undefined>((best, i) => (best === undefined || filled(raw[i]) > filled(raw[best]) ? i : best), undefined);
  const seen = new Set<string>();
  const troubled = order.filter((i) => {
    const kind = (problems[i] ?? []).join("; ");
    return kind && !seen.has(kind) && !!seen.add(kind);
  });
  const picks = [typical, troubled[0], order.find((i) => total(raw[i])), order.find((i) => !total(raw[i]) && usual.some((h) => !(raw[i][h] ?? "").trim())), ...troubled.slice(1), ...order];
  return [...new Set(picks.filter((i): i is number => i !== undefined))].slice(0, 3);
}

/**
 * Made-up copies of the picked rows: each original row under its headers, and the same row under the fields it was matched to. A cell is
 * kept only when it is empty, one of its field's own choices or a code of a letter or two; layout words inside a cell stay, as in `madeUp`.
 */
export function madeUpRows(raw: Cells[], mapped: Cells[], mapping: Record<string, string>, fields: { key: string; type: string; choices?: string[] }[], picks: number[]): { row: Cells; raw: Cells }[] {
  const cell = (v: string) => (/^\s*\p{L}{1,2}\s*$/u.test(v) ? v : madeUp(v));
  return picks.map((i) => {
    const fake = Object.fromEntries(Object.entries(raw[i]).map(([h, v]) => [h, cell(v)]));
    const row = Object.fromEntries(
      Object.entries(mapped[i]).map(([k, v]) => {
        const f = fields.find((x) => x.key === k);
        const from = mapping[k];
        // A value the match step set, such as today's date or one of the person's own categories, has no column to follow.
        return [k, f?.choices?.includes(v) ? v : from && raw[i][from] === v ? fake[from] : cell(v)];
      }),
    );
    return { row, raw: fake };
  });
}
