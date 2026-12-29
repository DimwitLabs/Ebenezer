import type { ReactNode } from "react";

export function Segmented<K extends string>({
  options,
  value,
  desc,
  counts,
  onChange,
  label,
  className,
}: {
  options: [K, ReactNode, string?][];
  value: K;
  desc?: boolean;
  counts?: Partial<Record<K, number>>;
  onChange: (k: K) => void;
  label: string;
  className?: string;
}) {
  return (
    <div className={`seg${className ? ` ${className}` : ""}`} role="radiogroup" aria-label={label}>
      {options.map(([k, l, name]) => (
        <button className="ydw-state ydw-focus" key={k} type="button" role="radio" aria-checked={value === k} aria-label={name} title={name} onClick={() => onChange(k)}>
          {l}
          {counts?.[k] !== undefined && <i className="seg-n">{counts[k]}</i>}
          {value === k && desc !== undefined && (
            <span className="ms" aria-hidden="true">
              {desc ? "arrow_downward" : "arrow_upward"}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
