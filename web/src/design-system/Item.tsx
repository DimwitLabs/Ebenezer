import type { ReactNode } from "react";

interface Props {
  icon: string;
  title: ReactNode;
  detail?: ReactNode;
  children?: ReactNode;
  tone?: "on" | "bad" | "idle";
  className?: string;
  chevron?: boolean;
  onClick?: () => void;
  /** Makes the row a link that opens in a new tab; onClick then runs as it is followed. */
  href?: string;
}

export function Item({ icon, title, detail, children, tone, className, chevron, onClick, href }: Props) {
  const cls = `item${className ? ` ${className}` : ""}`;
  const body = (
    <>
      <span className={`item-i ms${tone ? ` ${tone}` : ""}`} aria-hidden="true">
        {icon}
      </span>
      <div className="item-t">
        <b>{title}</b>
        {detail && <span>{detail}</span>}
      </div>
      {children && <div className="item-a">{children}</div>}
      {(chevron || href) && (
        <span className="item-go ms" aria-hidden="true">
          {href ? "open_in_new" : "chevron_right"}
        </span>
      )}
    </>
  );
  if (href)
    return (
      <a className={cls} href={href} target="_blank" rel="noreferrer noopener" onClick={onClick} onAuxClick={(e) => e.button === 1 && onClick?.()}>
        <md-ripple />
        <md-focus-ring />
        {body}
      </a>
    );
  if (!onClick) return <div className={cls}>{body}</div>;
  return (
    <button type="button" className={cls} onClick={onClick}>
      <md-ripple />
      <md-focus-ring />
      {body}
    </button>
  );
}
