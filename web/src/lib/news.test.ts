import { describe, expect, it } from "vitest";

import type { NewsItem } from "./api";
import { boldParts, inFilter, newsCounts, readWhen } from "./news";

const story = (verdict: string, read = false, saved = false) => ({ verdict, read, saved }) as NewsItem;

describe("boldParts", () => {
  it("bolds what sits between pairs of asterisks", () => {
    expect(boldParts("**HDFC Bank**'s bonus and **TCS**.")).toEqual([
      { text: "HDFC Bank", bold: true },
      { text: "'s bonus and ", bold: false },
      { text: "TCS", bold: true },
      { text: ".", bold: false },
    ]);
  });
  it("leaves everything else as the text it is", () => {
    expect(boldParts("<b>ITC</b> *one* [x](y) **open")).toEqual([{ text: "<b>ITC</b> *one* [x](y) **open", bold: false }]);
    expect(boldParts("")).toEqual([]);
  });
});

describe("news filters", () => {
  const items = [story("signal"), story("signal", true, true), story("humbug"), story("humbug", false, true), story(""), story("stale")];
  it("counts each filter", () => {
    expect(newsCounts(items)).toEqual({ unread: 2, saved: 2, signal: 2, humbug: 2, all: 6 });
  });
  it("keeps noise and read stories out of unread", () => {
    expect(items.map((n) => inFilter(n, "unread"))).toEqual([true, false, false, false, true, false]);
  });
});

describe("readWhen", () => {
  const now = new Date(2026, 11, 11, 20, 0);
  it("says the time and how long ago the day was", () => {
    expect(readWhen(new Date(2026, 11, 11, 18, 30).toISOString(), now)).toBe("18:30 today");
    expect(readWhen(new Date(2026, 11, 10, 7, 5).toISOString(), now)).toBe("07:05 yesterday");
    expect(readWhen(new Date(2026, 11, 8, 23, 30).toISOString(), now)).toMatch(/^23:30 on 8 /);
  });
});
