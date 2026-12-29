import { Button, type ButtonProps } from "@dimwitlabs/youdimwit";
import type { AnchorHTMLAttributes, ReactNode } from "react";

type Props = AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: ButtonProps["variant"]; icon?: ReactNode; disabled?: boolean };

// shortcut: the kit's Button cannot be a link, so this borrows its class names; use Button once it takes href.
export default function LinkButton({ variant = "filled", icon, disabled, href, children, ...rest }: Props) {
  if (disabled || !href)
    return (
      <Button variant={variant} icon={icon} disabled>
        {children}
      </Button>
    );
  return (
    <a {...rest} href={href} rel={rest.target === "_blank" ? "noreferrer" : undefined} className={`ydw-button ydw-state ydw-focus ydw-target ydw-button-${variant} ydw-size-s ydw-shape-round`}>
      {icon && <span className="ydw-button-icon">{icon}</span>}
      <span className="ydw-button-label">{children}</span>
    </a>
  );
}
