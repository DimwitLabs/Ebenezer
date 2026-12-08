import { useEffect, useMemo, useState } from "react";

import { get, post } from "./api";

export type Found = { isin: string; name: string; house?: string; symbol?: string; bseCode?: string };
export type Searchable = "fund" | "stock" | "bond";

export const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

let houses: Promise<string[]> | null = null;
let known: string[] = [];

// Fund houses change only with AMFI's list, so one fetch serves every lookup on the page.
export function useHouses(): string[] {
  const [list, setList] = useState(known);
  useEffect(() => {
    let live = true;
    houses ??= get<string[]>("/funds/houses")
      .then((h) => (known = h))
      .catch(() => ((houses = null), []));
    void houses.then((h) => live && setList(h));
    return () => {
      live = false;
    };
  }, []);
  return list;
}

/**
 * Searches as the person types: a fund house's whole list when one is picked, filtered here,
 * or else the server's list for the kind, a moment after typing stops.
 * @returns results null while a search is on its way.
 */
export function useSecuritySearch(kind: Searchable, query: string, house = ""): { results: Found[] | null; error: string | null } {
  const [funds, setFunds] = useState<Found[] | null>(null);
  const [searched, setSearched] = useState<Found[] | null>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    if (!house) return void setFunds([]);
    let live = true;
    setFunds(null);
    get<Found[]>(`/funds?house=${encodeURIComponent(house)}`)
      .then((r) => live && setFunds(r))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [house]);

  useEffect(() => {
    const q = query.trim();
    setError(null);
    if (house || q.length < 2) return void setSearched([]);
    let live = true;
    setSearched(null);
    const t = setTimeout(() => {
      const found =
        kind === "fund" ? post<Record<string, Found[]>>("/funds/match", { names: [q], limit: 50 }).then((r) => r[q] ?? []) : get<Found[]>(`/securities?kind=${kind}&q=${encodeURIComponent(q)}`);
      found.then((r) => live && setSearched(r)).catch((e: Error) => live && setError(e.message));
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [kind, house, query]);

  const matching = useMemo(() => {
    const wanted = words(query);
    return funds && funds.filter((f) => wanted.every((w) => f.name.toLowerCase().includes(w)));
  }, [funds, query]);

  return { results: house ? matching : searched, error };
}
