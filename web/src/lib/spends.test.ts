import { describe, expect, it } from "vitest";

import type { Spend } from "./api";
import { axisLabel, bigLine, biggest, cardOnPage, glide, pointsAt, starters, trend } from "./spends";

const sp = (day: string, amount: number, category: string, item = "x"): Spend => ({ id: `${day}${amount}${item}`, day, item, amount, category, paidWith: "", asking: false, note: "" });

const spends = [
  sp("2026-10-10", 200, "Cabs"),
  sp("2026-10-03", 220, "Cabs"),
  sp("2026-09-28", 180, "Cabs"),
  sp("2026-09-20", 210, "Cabs"),
  sp("2026-10-01", 2400, "Bills", "Electricity"),
  sp("2026-10-05", -300, "Cabs"),
  sp("2026-07-01", 999, "Old"),
];

describe("trend", () => {
  it("draws the big line at the middle of what each category usually costs", () => {
    const tea = Array.from({ length: 20 }, (_, i) => sp("2026-10-01", 20, "Tea", `t${i}`));
    expect(bigLine([...tea, sp("2026-10-01", 300, "Lunch"), sp("2026-10-02", 4000, "Groceries"), sp("2026-10-03", 30000, "Rent")])).toBe(2150);
    expect(bigLine([])).toBe(0);
  });

  it("places a category by its usual spend, not its average", () => {
    const car = [sp("2026-10-01", 300, "Car"), sp("2026-10-02", 300, "Car"), sp("2026-10-03", 40000, "Car")];
    expect(pointsAt(car, "2026-10-11", 1000)[0]).toMatchObject({ a: 300, t: 40600, q: "sr" });
  });

  it("sorts categories by how often and how big against the line", () => {
    const ps = pointsAt(spends, "2026-10-11", 215);
    expect(ps.find((p) => p.name === "Cabs")).toMatchObject({ n: 4, q: "so" });
    expect(ps.find((p) => p.name === "Bills")).toMatchObject({ n: 1, q: "br" });
    expect(ps.find((p) => p.name === "Old")).toBeUndefined();
  });

  it("draws the line from the range's spends and steps back a week at a time", () => {
    const t = trend(spends, 90, "2026-10-11");
    expect(t.big).toBe(1302.5);
    expect(t.frames.at(-1)?.end).toBe("2026-10-11");
    expect(t.frames.at(-2)?.end).toBe("2026-10-04");
    expect(t.frames.length).toBeLessThanOrEqual(60);
  });

  it("names the biggest spends in the window", () => {
    expect(biggest(spends, "2026-10-11", null, 1)[0].item).toBe("Electricity");
  });
});

describe("cardOnPage", () => {
  it("names the card a link is about, so a near match shows", () => {
    expect(cardOnPage("https://www.paisabazaar.com/hdfc-bank/hdfc-regalia-gold-credit-card/")).toBe("HDFC Regalia Gold Credit Card");
    expect(cardOnPage("https://www.paisabazaar.com/sbi-bank/cashback-sbi-card/")).toBe("Cashback SBI Card");
    expect(cardOnPage("https://example.com")).toBe("");
  });
});

describe("glide", () => {
  it("passes through every stop and never goes beyond its neighbours", () => {
    const stops = [0, 10, 90, 90, 40, 45];
    const line = glide(stops);
    expect(stops.map((_, i) => line[i * 8])).toEqual(stops);
    line.forEach((v, k) => {
      const [a, b] = [stops[Math.floor(k / 8)], stops[Math.min(5, Math.floor(k / 8) + 1)]];
      expect(v).toBeGreaterThanOrEqual(Math.min(a, b) - 1e-9);
      expect(v).toBeLessThanOrEqual(Math.max(a, b) + 1e-9);
    });
  });
});

describe("starters", () => {
  const methods = [
    { key: "account:1", name: "Savings", kind: "account" },
    { key: "card:1", name: "Everyday", kind: "card" },
    { key: "card:2", name: "Reserve", kind: "card" },
  ];
  const cards = [
    { id: "1", name: "Everyday", limit: 100000 },
    { id: "2", name: "Reserve", limit: null },
  ];
  const texts = (list: Spend[]) => starters({ spends: list, methods, cards } as never, "2026-10-12").map((s) => s.text);
  const on = (s: Spend, paidWith: string): Spend => ({ ...s, paidWith });

  it("gives examples until there are a few spends", () => {
    expect(texts([sp("2026-10-10", 200, "Cabs", "Uber")])).toEqual(["swiggy 450 on everyday", "electricity 2,340 from savings", "how much on food this month?", "what's left on everyday?"]);
  });

  it("then suggests what you log most, at its latest amount, and asks about this month", () => {
    const mine = [
      on(sp("2026-10-01", 32000, "Rent", "Rent"), "account:1"),
      on(sp("2026-10-02", 180, "Cabs", "Uber"), "card:2"),
      on(sp("2026-10-10", 1250, "Cabs", "Uber"), "card:2"),
      on(sp("2026-10-05", 90, "Food", "UPI/DR/4411/ZOMATO"), "card:2"),
      on(sp("2026-10-06", 90, "Food", "UPI/DR/4411/ZOMATO"), "card:2"),
      on(sp("2026-10-07", 90, "Food", "UPI/DR/4411/ZOMATO"), "card:2"),
    ];
    expect(texts(mine)).toEqual(["uber 1,250 on reserve", "rent 32,000 from savings", "how much on cabs this month?", "what do I owe on reserve?"]);
  });
});

describe("axisLabel", () => {
  it("reads as days, then months, then years as the range grows", () => {
    expect(axisLabel("2026-09-01", "2026-11-01")("2026-10-12")).toBe("12 Oct");
    expect(axisLabel("2026-01-01", "2026-12-28")("2026-10-12")).toBe("Oct 2026");
    expect(axisLabel("2019-01-01", "2026-12-28")("2024-10-12")).toBe("2024");
  });
});
