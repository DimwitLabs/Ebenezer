import type { NewsItem } from "./api";

export type NewsFilter = "unread" | "saved" | "signal" | "humbug" | "all";

export const NEWS_FILTERS: [NewsFilter, string][] = [
  ["unread", "Unread"],
  ["saved", "Read later"],
  ["signal", "Signal"],
  ["humbug", "Humbug"],
  ["all", "Everything"],
];

// What the judge put aside never asks to be read; a story it has not seen still does.
export const unread = (n: NewsItem) => !n.read && (n.verdict === "signal" || n.verdict === "");

export function inFilter(n: NewsItem, f: NewsFilter): boolean {
  if (f === "unread") return unread(n);
  if (f === "saved") return n.saved;
  return f === "all" || n.verdict === f;
}

export const newsCounts = (items: NewsItem[]) => Object.fromEntries(NEWS_FILTERS.map(([f]) => [f, items.filter((n) => inFilter(n, f)).length])) as Record<NewsFilter, number>;

/** Splits a read into plain and bold runs. It knows `**bold**` and nothing else, so whatever the model writes stays text. */
export function boldParts(text: string): { text: string; bold: boolean }[] {
  return text
    .split(/\*\*([^*]+)\*\*/)
    .map((t, i) => ({ text: t, bold: i % 2 === 1 }))
    .filter((p) => p.text);
}

export function readWhen(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const days = Math.round((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000);
  const time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  if (days === 0) return `${time} today`;
  if (days === 1) return `${time} yesterday`;
  return `${time} on ${d.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`;
}
