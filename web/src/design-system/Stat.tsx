import { Stat as KitStat, StatGroup } from "@dimwitlabs/youdimwit";
import type { ReactNode } from "react";

export interface StatItem {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  /** "up" and "down" colour the figure; anything else leaves it plain. */
  tone?: string;
}

const TONE = { up: "primary", down: "error" } as const;
const item = ({ label, value, sub, tone }: StatItem, key?: number) => <KitStat key={key} label={label} value={value} sub={sub} valueTone={TONE[tone as keyof typeof TONE]} />;

/** One figure on a tile of its own, for a grid of cards. */
export function Stat({ className, ...s }: StatItem & { className?: string }) {
  return (
    <StatGroup look="tile" className={className}>
      {item(s)}
    </StatGroup>
  );
}

export function Stats({ items, look, className }: { items: StatItem[]; look: "tile" | "box" | "plain"; className?: string }) {
  return (
    <StatGroup look={look} className={className}>
      {items.map(item)}
    </StatGroup>
  );
}
