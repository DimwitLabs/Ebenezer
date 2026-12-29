import { Chip, ChipSet } from "@dimwitlabs/youdimwit";

export function ToggleChips<K extends string>({ label, options, on, onPick }: { label: string; options: [K, string][]; on: (k: K) => boolean; onPick: (k: K) => void; radio?: boolean }) {
  return (
    <div className="chips">
      <ChipSet label={label}>
        {options.map(([k, l]) => (
          <Chip key={k} variant="filter" selected={on(k)} onClick={() => onPick(k)}>
            {l}
          </Chip>
        ))}
      </ChipSet>
    </div>
  );
}

export function RemovableChips({ items, onRemove, disabled, className }: { items: [string, string][]; onRemove: (key: string) => void; disabled?: boolean; className?: string }) {
  return (
    <div className={className ?? "chips"}>
      <ChipSet>
        {items.map(([k, l]) => (
          <Chip key={k} variant="input" disabled={disabled} onRemove={() => onRemove(k)}>
            {l}
          </Chip>
        ))}
      </ChipSet>
    </div>
  );
}
