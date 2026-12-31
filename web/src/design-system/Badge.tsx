import { Tag } from "@dimwitlabs/youdimwit";
import type { CSSProperties, MouseEvent, ReactNode } from "react";

const TONE = { ok: "info", bad: "negative", new: "tertiary", on: "positive", warn: "warning" } as const;

export function Badge({
  children,
  icon,
  tone,
  title,
  className = "",
  onClick,
  disabled,
  href,
  download,
}: {
  children: ReactNode;
  icon?: string;
  tone?: keyof typeof TONE;
  title?: string;
  className?: string;
  onClick?: (e: MouseEvent) => void;
  disabled?: boolean;
  href?: string;
  download?: boolean;
}) {
  const look = { size: "s", tone: tone ? TONE[tone] : "neutral", icon } as const;
  if (href || onClick) {
    return (
      <Tag
        {...look}
        className={`badge ${className}`}
        href={href}
        download={download}
        title={title}
        aria-label={href ? title : undefined}
        aria-disabled={disabled || undefined}
        onClick={disabled ? (e) => e.preventDefault() : onClick}
      >
        {children}
      </Tag>
    );
  }
  const tag = (
    <Tag {...look} className={title ? undefined : `badge ${className}`}>
      {children}
    </Tag>
  );
  return title ? (
    <span className={`badge ${className}`} title={title}>
      {tag}
    </span>
  ) : (
    tag
  );
}

export function IconBadge({
  icon,
  size = 40,
  tone,
  round,
  color,
}: {
  icon: string;
  size?: 28 | 32 | 36 | 40 | 44;
  tone?: "pc" | "primary" | "tertiary" | "note" | "error";
  round?: boolean;
  color?: string;
}) {
  return (
    <span
      className={`ib ms s${size}${round ? " round" : ""}${tone ? ` ${tone}` : ""}${color ? " ink" : ""}`}
      style={color ? ({ background: color, color: color.includes("--seg") ? color.replace("--seg", "--on-seg") : undefined } as CSSProperties) : undefined}
      aria-hidden="true"
    >
      {icon}
    </span>
  );
}
