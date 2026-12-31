import { Button, ButtonGroup, Icon } from "@dimwitlabs/youdimwit";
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
}: {
  options: (readonly [K, string, ReactNode?])[];
  value: K;
  desc?: boolean;
  counts?: Partial<Record<K, number>>;
  onChange: (k: K) => void;
  label: string;
  className?: string;
}) {
  return (
    <ButtonGroup connected aria-label={label} className={`seg${className ? ` ${className}` : ""}`}>
      {options.map(([k, l, icon]) => {
        const on = value === k;
        const sorted = on && desc !== undefined;
        return (
          <Button key={k} variant="tonal" selected={on} onClick={() => onChange(k)} trailingIcon={sorted} icon={sorted ? <Icon>{desc ? "arrow_downward" : "arrow_upward"}</Icon> : icon}>
            {l}
            {counts?.[k] !== undefined && <i className="seg-n">{counts[k]}</i>}
          </Button>
        );
      })}
    </ButtonGroup>
  );
}
