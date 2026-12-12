import type { ReactNode } from "react";

/** A quiet accordion for an explainer inside a card or step: closed it is one row with a title and a summary line. */
export function Details({ icon, title, summary, children }: { icon: string; title: string; summary?: ReactNode; children: ReactNode }) {
  return (
    <details className="acc">
      <summary>
        <span className="ms" aria-hidden="true">
          {icon}
        </span>
        <span className="acc-t">
          <b>{title}</b>
          {summary && <span>{summary}</span>}
        </span>
        <span className="ms acc-c" aria-hidden="true">
          expand_more
        </span>
      </summary>
      <div className="acc-b">{children}</div>
    </details>
  );
}
