import { Dialog as KitDialog, Icon } from "@dimwitlabs/youdimwit";
import type { ReactNode } from "react";

interface Props {
  title: string;
  icon?: string;
  onClose: () => void;
  narrow?: boolean;
  /** A question with a yes and a no; it floats at its own size, even on a phone. */
  small?: boolean;
  tone?: "danger";
  steps?: string[];
  step?: number;
  footer?: ReactNode;
  children: ReactNode;
}

// A form is the kit's full-screen dialog, which fills a phone and floats on wider screens.
export default function Dialog({ title, icon, onClose, narrow, small, tone, steps, step, footer, children }: Props) {
  const shared = { open: true, onClose, headline: title, icon: icon && <Icon>{icon}</Icon>, tone, close: "end" as const };
  if (small)
    return (
      <KitDialog {...shared} actions={footer} className="small">
        {children}
      </KitDialog>
    );
  return (
    <KitDialog {...shared} fullScreen steps={steps} step={step} footer={footer} className={narrow ? "narrow" : "wide"}>
      <div className="dlg-b">{children}</div>
    </KitDialog>
  );
}
