import type { Found } from "./search";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

const iso = (d: string, m: number, yy: string) => (m >= 1 && m <= 12 && +d >= 1 && +d <= 31 ? `20${yy}-${String(m).padStart(2, "0")}-${d}` : undefined);

/**
 * Reads a bond's type, and its maturity when the exchange's code spells out a whole date: a T-bill's 182D040227,
 * a strip's GS12DEC28C, an NCD's 19-03-27. An SGB's code gives only the month, so its maturity is left to the person.
 */
export function bondFacts(b: Pick<Found, "symbol" | "name" | "isin">): { type?: string; maturity?: string } {
  const sym = (b.symbol ?? "").toUpperCase();
  const name = b.name.toUpperCase();
  let m: RegExpMatchArray | null;
  if (/^SGB/.test(sym) || /GOLD ?BOND|SOVEREIGN GOLD/.test(name)) return { type: "Sovereign gold bond" };
  if ((m = sym.match(/^(?:91|182|364)(?:D|T|TB)(\d{2})(\d{2})(\d{2})$/))) return { type: "Treasury bill", maturity: iso(m[1], +m[2], m[3]) };
  if (/TBILL|T-BILL/.test(name)) return { type: "Treasury bill" };
  if ((m = sym.match(/^GS(\d{2})([A-Z]{3})(\d{2})/)) && MONTHS.includes(m[2])) return { type: "Government security", maturity: iso(m[1], MONTHS.indexOf(m[2]) + 1, m[3]) };
  if (/SDL/.test(sym + name)) return { type: "State development loan" };
  if (/PERP/.test(sym + name)) return { type: "Perpetual" };
  if (/TAX ?FREE/.test(name)) return { type: "Tax-free" };
  if (/^\d+GS\d{4}$|^GSEC/.test(sym) || /GOI/.test(name)) return { type: "Government security" };
  if ((m = name.match(/(\d{2})-(\d{2})-(\d{2})-NCD/))) return { type: "Corporate", maturity: iso(m[1], +m[2], m[3]) };
  return b.isin.startsWith("INE") ? { type: "Corporate" } : {};
}
