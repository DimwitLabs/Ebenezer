import type { ReactNode } from "react";

interface Props {
  count: number;
  /** Every row that could be picked in this view; Select all is offered until they all are. */
  total: number;
  onAll: () => void;
  onClear: () => void;
  children: ReactNode;
}

/** Stands in for a card's head while rows are picked: how many, and what to do with them. On a phone it sticks to the bottom of the screen. */
export function SelectionBar({ count, total, onAll, onClear, children }: Props) {
  return (
    <div className="selbar" role="toolbar" aria-label="Picked rows">
      <md-icon-button aria-label="Clear the selection" title="Clear" onClick={onClear}>
        <md-icon>close</md-icon>
      </md-icon-button>
      <b aria-live="polite">{count} selected</b>
      {count < total && <md-text-button onClick={onAll}>Select all {total}</md-text-button>}
      <span className="selbar-a">{children}</span>
    </div>
  );
}
