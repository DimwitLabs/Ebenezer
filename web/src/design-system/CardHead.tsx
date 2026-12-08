import type { ReactNode } from "react";

interface Fold {
  open: boolean;
  onToggle: () => void;
  count?: number;
  /** The id of the body the head opens, for aria-controls. */
  id: string;
}

// A folding head's actions stay in the head, so they work whether the card is open or shut.
export function CardHead({ title, help, fold, children }: { title: ReactNode; help?: ReactNode; fold?: Fold; children?: ReactNode }) {
  if (fold)
    return (
      // The whole row toggles, but a click on one of the actions in it is that action's alone.
      <div
        className={`card-h ch-fold${fold.open ? "" : " shut"}`}
        onClick={(e) => {
          if (!(e.target as Element).closest("button, a, [role=button], md-icon-button, md-filled-tonal-button, md-text-button, md-filled-button, md-outlined-button")) fold.onToggle();
        }}
      >
        <button type="button" className="ch-t" aria-expanded={fold.open} aria-controls={fold.id} onClick={fold.onToggle}>
          <md-focus-ring />
          <span className="ms ch-c" aria-hidden="true">
            expand_more
          </span>
          <span>
            <h3>
              {title}
              {fold.count !== undefined && <span className="ch-n">{fold.count.toLocaleString("en-IN")}</span>}
            </h3>
            {help && <p className="help">{help}</p>}
          </span>
        </button>
        {children}
      </div>
    );
  return (
    <div className="card-h">
      {help ? (
        <div>
          <h3>{title}</h3>
          <p className="help">{help}</p>
        </div>
      ) : (
        <h3>{title}</h3>
      )}
      {children}
    </div>
  );
}
