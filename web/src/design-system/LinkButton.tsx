import { Button, type ButtonProps } from "@dimwitlabs/youdimwit";
import type { AnchorHTMLAttributes, ReactNode } from "react";

type Props = AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: ButtonProps["variant"]; size?: "xs" | "s"; icon?: ReactNode; disabled?: boolean };

// shortcut: the kit's Button cannot be a link, so this borrows its class names; use Button once it takes href.
export default function LinkButton({ variant = "filled", size = "s", icon, disabled, href, className = "", children, ...rest }: Props) {
  if (disabled || !href)
    return (
      <Button variant={variant} size={size} icon={icon} className={className} disabled>
        {children}
      </Button>
    );
  return (
    <a
      {...rest}
      href={href}
      rel={rest.target === "_blank" ? "noreferrer" : undefined}
      className={`ydw-button ydw-state ydw-focus ydw-target ydw-button-${variant} ydw-size-${size} ydw-shape-round ${className}`}
    >
      {icon && <span className="ydw-button-icon">{icon}</span>}
      <span className="ydw-button-label">{children}</span>
    </a>
  );
}
