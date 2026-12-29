import { Button, Icon, Tag } from "@dimwitlabs/youdimwit";
import type { CSSProperties, MouseEvent, ReactNode } from "react";

import LinkButton from "./LinkButton";

const TONE = { ok: "info", bad: "negative", new: "tertiary", on: "positive", warn: "warning" } as const;

// A badge that does something is a small button; one that only says something is a tag.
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
  const glyph = icon ? <Icon>{icon}</Icon> : undefined;
  if (href)
    return (
      <LinkButton variant="tonal" size="xs" className={`badge ${className}`} icon={glyph} href={href} download={download} title={title} aria-label={title} onClick={onClick}>
        {children}
      </LinkButton>
    );
  if (onClick)
    return (
      <Button variant="tonal" size="xs" className={`badge ${className}`} icon={glyph} title={title} onClick={onClick} disabled={disabled}>
        {children}
      </Button>
    );
  const tag = (
    <Tag size="s" tone={tone ? TONE[tone] : "neutral"} icon={icon} className={title ? undefined : `badge ${className}`}>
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
