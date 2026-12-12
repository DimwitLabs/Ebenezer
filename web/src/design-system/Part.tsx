import type { ReactNode } from "react";

/** A headed part of a long form or card: an icon, a title, an optional hint beside it, then its fields. */
export function Part({ icon, title, hint, children }: { icon: string; title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="part" role="group" aria-label={title}>
      <div className="part-h">
        <span className="ms" aria-hidden="true">
          {icon}
        </span>
        {title}
        {hint && <small>{hint}</small>}
      </div>
      {children}
    </div>
  );
}
