import { Checkbox } from "@dimwitlabs/youdimwit";
import { useState, type ReactNode } from "react";

export interface RowCard {
  key: string;
  title: ReactNode;
  meta?: ReactNode;
  figure?: ReactNode;
  details: [string, ReactNode][];
  actions?: ReactNode;
  pick?: { on: boolean; label: string; toggle: () => void };
}

// A table row on a phone: what tells rows apart stays in view, and the rest opens on a tap instead of scrolling sideways.
export function RowCards({ cards }: { cards: RowCard[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ul className="rowcards">
      {cards.map((c) => {
        const on = open === c.key;
        return (
          <li key={c.key} className={[on && "open", c.pick && "pick", c.pick?.on && "on"].filter(Boolean).join(" ") || undefined}>
            {c.pick && <Checkbox checked={c.pick.on} aria-label={c.pick.label} onChange={c.pick.toggle} />}
            <button type="button" className="rc-head" aria-expanded={on} onClick={() => setOpen(on ? null : c.key)}>
              <md-ripple />
              <span className="rc-main">
                {c.title}
                {c.meta && <span className="rc-meta">{c.meta}</span>}
              </span>
              {c.figure && <span className="rc-fig">{c.figure}</span>}
              <span className="ms rc-chev" aria-hidden="true">
                expand_more
              </span>
            </button>
            {on && (
              <div className="rc-body">
                {c.details.length > 0 && (
                  <dl>
                    {c.details.map(([label, value]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {c.actions && <div className="rc-acts">{c.actions}</div>}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
