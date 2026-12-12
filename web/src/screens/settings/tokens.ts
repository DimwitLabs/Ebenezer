import type { ApiToken, Portfolio } from "../../lib/api";
import { ago, date } from "../../lib/format";

// A portfolio the person has since left drops out of the line, as the token can no longer read it either.
export function scopeLine(t: ApiToken, portfolios: Pick<Portfolio, "id" | "name">[]): string {
  const names = portfolios.filter((p) => t.portfolios.includes(p.id)).map((p) => p.name);
  const reads = names.length ? `${names.join(", ")}, read only` : "Nothing it can read any more";
  const used = t.lastUsedAt ? `last used ${ago(t.lastUsedAt)}` : "never used";
  return [reads, used, t.expiresAt && `ends ${date(t.expiresAt)}`].filter(Boolean).join(" · ");
}
