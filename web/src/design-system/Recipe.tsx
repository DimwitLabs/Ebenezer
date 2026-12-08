import type { ReactNode } from "react";

/** Numbered steps joined by a line, for anything that reads best as a process in order. */
export function Recipe({ compact, children }: { compact?: boolean; children: ReactNode }) {
  return <div className={`recipe${compact ? " compact" : ""}`}>{children}</div>;
}

export function Step({ n, title, note, children }: { n: number; title: string; note?: string; children?: ReactNode }) {
  return (
    <section className="rstep">
      <span className="rdot" aria-hidden="true">
        {n}
      </span>
      <div className="rstep-b">
        <h3>
          {title}
          {note && <span>{note}</span>}
        </h3>
        {children}
      </div>
    </section>
  );
}
