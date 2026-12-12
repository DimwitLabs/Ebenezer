import type { MetalRates } from "./api";
import { amount, date, money, qty, short } from "./format";

/** A gram's rate for a metal as the section's choices name it; the server values bullion the same way, and an unmarked row as 24 karat gold. */
export function metalRate(metal: string, rates: MetalRates): number {
  const m = metal.trim().toLowerCase();
  if (m === "silver") return rates.silverPerGram;
  const karat = /(\d+)k$/.exec(m);
  return (rates.goldPerGram * (karat ? Number(karat[1]) : 24)) / 24;
}

export interface MetalSays {
  // What the metal is worth today, and how that was worked out.
  worth?: { title: string; line: string };
  // What the metal cost on the day, when only its rate that day is known.
  then?: { line: string; cost: number };
}

/** What to say under a bullion form as it is filled: the metal's value today, and its cost on the day from a rate the person typed. */
export function metalSays(row: Record<string, string>, rates: MetalRates | null): MetalSays {
  const grams = amount(row.grams ?? "") ?? 0;
  const metal = (row.metal ?? "").trim();
  const purity = metal.toLowerCase() === "silver" ? "silver" : metal.replace(/^gold\s*/i, "") || "24K";
  const out: MetalSays = {};
  if (grams <= 0) return out;
  const rate = rates ? metalRate(metal, rates) : 0;
  const paid = amount(row.cost ?? "");
  if (rate > 0) {
    const worth = grams * rate;
    const over = paid !== null && paid > worth ? ` I count the metal, so the ${short(paid - worth)} of making charges and stones shows as a loss.` : "";
    out.worth = { title: `The metal alone is worth ${money(worth)} today`, line: `${qty(grams)} g of ${purity} at ${money(rate)} a gram.${over}` };
  }
  const was = amount(row.rate_then ?? "");
  if (was && paid === null) {
    const name = purity === "silver" ? "Silver" : metal ? `${purity} gold` : "Gold";
    const day = /^\d{4}-\d{2}-\d{2}$/.test(row.bought_on ?? "") ? `on ${date(row.bought_on)}` : "that day";
    out.then = { line: `${name} was ${money(was)} a gram ${day}, so the metal cost about ${money(grams * was)}.`, cost: Math.round(grams * was) };
  }
  return out;
}
