import { type CSSProperties, type ReactNode, useEffect, useState } from "react";

import "../../css/landing.css";

// Scroll-snap targets, one per stage, so the page settles on a stage instead of gliding past it.
export function Snaps({ stages }: { stages: number }) {
  return (
    <>
      {Array.from({ length: stages }, (_, i) => (
        <span key={i} className="snap" style={{ "--i": i } as CSSProperties} />
      ))}
    </>
  );
}

export function Icon({ name }: { name: string }) {
  return (
    <span className="ms" aria-hidden="true">
      {name}
    </span>
  );
}

export function Copy({ text }: { text: string }) {
  const [said, setSaid] = useState("");
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => setSaid("Copied"),
      () => setSaid("Could not copy. Select the command instead."),
    );
  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(""), 2000);
    return () => clearTimeout(t);
  }, [said]);
  return (
    <div className="cmd">
      <code tabIndex={0}>{text}</code>
      <button type="button" aria-label={`Copy ${text}`} onClick={copy}>
        <Icon name={said === "Copied" ? "check" : "content_copy"} />
      </button>
      <span className="sr" role="status">
        {said}
      </span>
    </div>
  );
}

export type Line = (string | [figure: string, colour: "up" | "down"])[];

const text = (p: Line[number]) => (typeof p === "string" ? p : p[0]);
const lengthOf = (line: Line) => line.reduce((n, p) => n + text(p).length, 0);

function upTo(line: Line, n: number): ReactNode[] {
  const out: ReactNode[] = [];
  let left = n;
  for (const [i, p] of line.entries()) {
    if (left <= 0) break;
    const part = text(p).slice(0, left);
    left -= part.length;
    out.push(
      typeof p === "string" ? (
        part
      ) : (
        <b key={i} className={p[1]}>
          {part}
        </b>
      ),
    );
  }
  return out;
}

// Every line also sits unseen in the same cell, so the box keeps the height of the longest and nothing below it moves.
export function Typed({ lines }: { lines: Line[] }) {
  const [at, setAt] = useState({ line: 0, n: lengthOf(lines[0]) });
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const done = at.n >= lengthOf(lines[at.line]);
    const t = setTimeout(() => setAt(done ? { line: (at.line + 1) % lines.length, n: 0 } : { line: at.line, n: at.n + 1 }), done ? 3200 : 38);
    return () => clearTimeout(t);
  }, [at, lines]);
  return (
    <p className="verdict">
      {lines.map((l, i) => (
        <span key={i} className="vsize" aria-hidden="true">
          {upTo(l, Infinity)}
        </span>
      ))}
      <span aria-hidden="true">
        {upTo(lines[at.line], at.n)}
        <span className="caret" />
      </span>
      <span className="sr">{lines[0].map(text).join("")}</span>
    </p>
  );
}
