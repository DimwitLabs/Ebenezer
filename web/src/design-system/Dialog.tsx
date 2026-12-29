import { Dialog as KitDialog, Icon } from "@dimwitlabs/youdimwit";
import type { ReactNode } from "react";

interface Props {
  title: string;
  /** Shown on a small dialog only; a form's header carries the title and the close button. */
  icon?: string;
  onClose: () => void;
  narrow?: boolean;
  /** A question with a yes and a no; it floats at its own size, even on a phone. */
  small?: boolean;
  tone?: "error";
  steps?: string[];
  step?: number;
  footer?: ReactNode;
  children: ReactNode;
}

// A form is the kit's full-screen dialog, which fills a phone and floats on wider screens; its buttons stay at the foot of the body, as the kit's header takes one action only.
export default function Dialog({ title, icon, onClose, narrow, small, tone, steps, step = 0, footer, children }: Props) {
  if (small)
    return (
      <KitDialog open onClose={onClose} headline={title} icon={icon && <Icon>{icon}</Icon>} actions={footer} className={`small${tone ? ` tone-${tone}` : ""}`}>
        {children}
      </KitDialog>
    );
  return (
    <KitDialog open onClose={onClose} headline={title} fullScreen className={narrow ? "narrow" : "wide"}>
      {steps && (
        <div className="steps">
          {steps.map((s, i) => (
            <span key={s} className={`step${i === step ? " on" : i < step ? " done" : ""}`} aria-current={i === step ? "step" : undefined}>
              <i aria-hidden="true">{i < step ? "✓\uFE0E" : i + 1}</i>
              <span className="sl">{s}</span>
            </span>
          ))}
        </div>
      )}
      <div className="dlg-b">{children}</div>
      {footer && <div className="dlg-f">{footer}</div>}
    </KitDialog>
  );
}
