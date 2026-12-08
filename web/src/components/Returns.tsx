import type { Returns } from "../lib/api";
import { pct, realReturn } from "../lib/format";
import Amount from "../design-system/Amount";
import type { HeroPill } from "../design-system/Hero";

export function returnsLine(r: Returns, benchmark: string, minDays: number): string {
  if (!r.days) return "No dated money yet, so no XIRR.";
  if (!r.eligible) return `XIRR shows after ${minDays} days. It has been ${r.days}.`;
  return `XIRR ${pct(r.xirr)} · ${pct(realReturn(r.xirr, r.inflation))} after ${r.inflation}% inflation · ${pct(r.benchmark)} in ${benchmark}`;
}

export function gainPill(gain: number, invested: number): HeroPill | undefined {
  if (invested <= 0) return undefined;
  return {
    icon: gain < 0 ? "south_east" : "north_east",
    bad: gain < 0,
    text: (
      <>
        <Amount n={gain} sign /> · {pct(gain / invested)}
      </>
    ),
  };
}
