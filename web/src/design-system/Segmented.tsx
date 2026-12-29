import { Icon, SegmentedButton } from "@dimwitlabs/youdimwit";
import type { ReactNode } from "react";

/** Each option is its key, its label and an icon; `desc` puts the sort arrow on the picked one. */
export function Segmented<K extends string>({
  options,
  value,
  desc,
  counts,
  onChange,
  label,
  className,
  size = "s",
}: {
  options: (readonly [K, string, ReactNode?])[];
  value: K;
  desc?: boolean;
  counts?: Partial<Record<K, number>>;
  onChange: (k: K) => void;
  label: string;
  className?: string;
  size?: "s" | "m";
}) {
  return (
    <SegmentedButton
      variant="track"
      thumb="inset"
      size={size}
      aria-label={label}
      className={className}
      value={value}
      onChange={(k) => onChange(k as K)}
      segments={options.map(([k, l, icon]) => ({ value: k, label: l, count: counts?.[k], icon: value === k && desc !== undefined ? <Icon>{desc ? "arrow_downward" : "arrow_upward"}</Icon> : icon }))}
    />
  );
}
