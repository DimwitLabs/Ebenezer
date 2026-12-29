import type { Expenses, Method, Spend, SpendCategory } from "./api";
import { nameCase } from "./format";

export const dayOf = (s: string) => s.slice(0, 10);

const DAY = 86400000;
export const toTime = (d: string) => Date.parse(`${dayOf(d)}T00:00:00Z`);
export const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// A colour follows the name, so a category looks the same in the chat, the ledger and the chart.
export function colorOf(name: string): string {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `var(--seg${(h % 7) + 1})`;
}

/** The ink that reads on a colorOf colour. */
export const inkOn = (color: string) => color.replace("--seg", "--on-seg");

export const iconOf = (cats: SpendCategory[], name: string) => cats.find((c) => c.name === name)?.icon ?? "category";

export const METHOD_ICON: Record<Method["kind"], string> = { card: "credit_card", account: "account_balance", cash: "payments" };

export function dayLabel(d: string, today = todayISO()): string {
  const diff = Math.round((toTime(today) - toTime(d)) / DAY);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return new Date(toTime(d)).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

/** The card a page is about, from its link: ".../hdfc-bank/regalia-gold-credit-card/" is "Regalia Gold Credit Card". */
export const cardOnPage = (link: string) => nameCase((link.match(/([^/]+-cards?)\/?$/)?.[1] ?? "").replace(/-/g, " ").toUpperCase());

const dated = (o: Intl.DateTimeFormatOptions) => (d: string) => new Date(toTime(d)).toLocaleDateString("en-IN", { ...o, timeZone: "UTC" });
export const shortDay = dated({ day: "numeric", month: "short" });
export const fullDay = dated({ day: "numeric", month: "short", year: "numeric" });

// Dates along a range read as days while they sit close, then months, then years, so marks months apart never show a day without its year.
export function axisLabel(from: string, to: string): (d: string) => string {
  const span = (toTime(to) - toTime(from)) / DAY;
  return span > 3 * 366 ? dated({ year: "numeric" }) : span > 93 ? dated({ month: "short", year: "numeric" }) : shortDay;
}

export type Quadrant = "bo" | "br" | "so" | "sr";

export const QUADRANT_NAME: Record<Quadrant, string> = { bo: "Big and often", br: "Big and rare", so: "Small and often", sr: "Small and rare" };
export const QUADRANT_MEANS: Record<Quadrant, string> = { bo: "Regular big spends", br: "Occasional big ones", so: "Habits that add up", sr: "Odds and ends" };

export interface Point {
  name: string;
  n: number;
  a: number;
  t: number;
  q: Quadrant;
}

export interface Frame {
  end: string;
  points: Point[];
}

export interface Trend {
  big: number;
  frames: Frame[];
  maxTotal: number;
}

export const WINDOW = 28;
export const OFTEN = 4;

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// The middle of what each category usually costs over the range, so about half the categories read as big.
export function bigLine(spends: Spend[]): number {
  const by = new Map<string, number[]>();
  for (const s of spends) if (s.amount > 0) by.set(s.category, [...(by.get(s.category) ?? []), s.amount]);
  return median([...by.values()].map(median));
}

export const inWindow = (sp: Spend, end: string, days = WINDOW) => {
  const t = toTime(sp.day);
  return t <= toTime(end) && t > toTime(end) - days * DAY;
};

export function pointsAt(spends: Spend[], end: string, big: number): Point[] {
  const by = new Map<string, number[]>();
  for (const sp of spends) {
    if (sp.amount <= 0 || !inWindow(sp, end)) continue;
    const name = sp.category || "No category";
    by.set(name, [...(by.get(name) ?? []), sp.amount]);
  }
  // A category sits by its usual spend, so one large repair does not make every car spend look big.
  return [...by].map(([name, xs]) => {
    const [n, a] = [xs.length, median(xs)];
    return { name, n, a, t: xs.reduce((t, v) => t + v, 0), q: `${a >= big ? "b" : "s"}${n >= OFTEN ? "o" : "r"}` as Quadrant };
  });
}

// Each frame is the four weeks to its day; frames step a week apart, or wider for long ranges, so a range never has more than 60.
export function trend(spends: Spend[], rangeDays: number | null, today = todayISO()): Trend {
  const first = spends.reduce((m, s) => Math.min(m, toTime(s.day)), toTime(today));
  const start = rangeDays === null ? first : toTime(today) - (rangeDays - 1) * DAY;
  const inRange = spends.filter((s) => toTime(s.day) >= start && toTime(s.day) <= toTime(today));
  const big = Math.round(bigLine(inRange));
  const firstEnd = Math.min(toTime(today), start + (WINDOW - 1) * DAY);
  const span = Math.round((toTime(today) - firstEnd) / DAY);
  const step = Math.max(7, Math.ceil(span / 59 / 7) * 7);
  const ends: string[] = [];
  for (let t = toTime(today); t >= firstEnd; t -= step * DAY) ends.unshift(isoDay(t));
  if (ends.length === 0) ends.push(today);
  const frames = ends.map((end) => ({ end, points: pointsAt(spends, end, big) }));
  const maxTotal = Math.max(1, ...frames.flatMap((f) => f.points.map((p) => p.t)));
  return { big, frames, maxTotal };
}

export function biggest(spends: Spend[], end: string, category: string | null, n = 3): Spend[] {
  return spends
    .filter((s) => s.amount > 0 && inWindow(s, end) && (category === null || (s.category || "No category") === category))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, n);
}

export function totals(spends: Spend[], end: string, category: string | null, days = WINDOW): { n: number; t: number; a: number } {
  const xs = spends.filter((s) => s.amount > 0 && inWindow(s, end, days) && (category === null || (s.category || "No category") === category)).map((s) => s.amount);
  return { n: xs.length, t: xs.reduce((t, v) => t + v, 0), a: median(xs) };
}

// A smooth line through the stops, sampled eight times between each pair. It never overshoots a stop, so a bubble stays inside its quadrant.
export function glide(stops: number[]): number[] {
  const step = stops.slice(1).map((v, i) => v - stops[i]);
  const slope = stops.map((_, i) => {
    const [a, b] = [step[i - 1] ?? 0, step[i] ?? 0];
    return a * b > 0 ? (2 * a * b) / (a + b) : 0;
  });
  const out = step.flatMap((d, i) =>
    Array.from({ length: 8 }, (_, k) => {
      const t = k / 8;
      return stops[i] + d * t * t * (3 - 2 * t) + slope[i] * t * (1 - t) ** 2 - slope[i + 1] * t * t * (1 - t);
    }),
  );
  return [...out, stops[stops.length - 1]];
}

const FEW = 5;

// What the chat suggests: examples at first, then your own recent habits once there are a few spends to go by.
export function starters(e: Pick<Expenses, "spends" | "methods" | "cards">, today = todayISO()): { icon: string; text: string }[] {
  const now = toTime(today);
  const recent = e.spends.filter((s) => s.amount > 0 && toTime(s.day) <= now && toTime(s.day) > now - 60 * DAY).sort((a, b) => toTime(b.day) - toTime(a.day));
  const known = recent.length >= FEW;
  const paid = (key: string) => {
    const m = e.methods.find((x) => x.key === key);
    return m ? ` ${m.kind === "card" ? "on" : m.kind === "account" ? "from" : "in"} ${m.name.toLowerCase()}` : "";
  };
  // Most often first; a tie goes to the latest, as that is the order they are met in.
  const most = (keys: string[]) => {
    const n = new Map<string, number>();
    for (const k of keys) n.set(k, (n.get(k) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  };
  // A bank's own wording, full of reference numbers, is nothing a person would type.
  const plain = recent.filter((s) => s.item.length <= 28 && !/[\d/*_]/.test(s.item));
  const habits = known
    ? most(plain.map((s) => s.item.toLowerCase()))
        .slice(0, 2)
        .map((item) => {
          const s = plain.find((x) => x.item.toLowerCase() === item)!;
          return `${item} ${Math.round(s.amount).toLocaleString("en-IN")}${paid(s.paidWith)}`;
        })
    : [];
  const first = (kind: string) => paid(e.methods.find((m) => m.kind === kind)?.key ?? "");
  const logs = [...habits, `swiggy 450${first("card")}`, `electricity 2,340${first("account")}`].slice(0, 2);

  // The biggest category this month that is more than one payment, so rent does not lead every time.
  const month = recent.filter((s) => s.category && dayOf(s.day).startsWith(today.slice(0, 7)));
  const sum = (c: string) => month.reduce((t, s) => t + (s.category === c ? s.amount : 0), 0);
  const category = [...new Set(month.map((s) => s.category))].filter((c) => month.filter((s) => s.category === c).length > 1).sort((a, b) => sum(b) - sum(a))[0];
  const asked = known ? (category ? `how much on ${category.toLowerCase()} this month?` : "what did I spend last month?") : "how much on food this month?";

  const used = most(recent.map((s) => s.paidWith)).find((k) => k.startsWith("card:"));
  const card = e.cards.find((c) => `card:${c.id}` === used) ?? e.cards[0];
  const name = card && (e.methods.find((m) => m.key === `card:${card.id}`)?.name ?? card.name).toLowerCase();
  return [
    ...logs.map((text) => ({ icon: "edit_note", text })),
    { icon: "query_stats", text: asked },
    card ? { icon: "credit_card", text: card.limit === null ? `what do I owe on ${name}?` : `what's left on ${name}?` } : { icon: "date_range", text: "what did I spend last week?" },
  ];
}

export const weeksBefore = (end: string, weeks = 4) => isoDay(toTime(end) - weeks * 7 * DAY);
