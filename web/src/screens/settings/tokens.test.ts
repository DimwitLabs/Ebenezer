import { expect, test } from "vitest";

import type { ApiToken } from "../../lib/api";
import { scopeLine } from "./tokens";

const portfolios = [
  { id: "a", name: "Household" },
  { id: "b", name: "Parents" },
];
const token: ApiToken = { id: "t", name: "Phone", tail: "9aVt", portfolios: ["a", "b"], createdAt: "2026-12-01T00:00:00Z", lastUsedAt: null, expiresAt: null };

test("names what a token reads and when it was used", () => {
  expect(scopeLine(token, portfolios)).toBe("Household, Parents, read only · never used");
  expect(scopeLine({ ...token, portfolios: ["a"], lastUsedAt: new Date(Date.now() - 4 * 60_000).toISOString() }, portfolios)).toBe("Household, read only · last used 4 min ago");
});

test("says when a token ends", () => {
  expect(scopeLine({ ...token, expiresAt: "2027-03-09T12:00:00Z" }, portfolios)).toBe("Household, Parents, read only · never used · ends 9 Mar 2027");
});

test("a portfolio the person left is no longer listed", () => {
  expect(scopeLine({ ...token, portfolios: ["gone"] }, portfolios)).toBe("Nothing it can read any more · never used");
});
