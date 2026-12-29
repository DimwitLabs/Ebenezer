import { Icon, IconButton } from "@dimwitlabs/youdimwit";
import { useEffect, useRef, useState, type ReactNode } from "react";

import type { MdDialog } from "@material/web/dialog/dialog.js";

import { IconBadge } from "./Badge";

interface Props {
  title: string;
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

export default function Dialog({ title, icon, onClose, narrow, small, tone, steps, step = 0, footer, children }: Props) {
  const ref = useRef<MdDialog>(null);
  const latest = useRef(onClose);
  latest.current = onClose;
  // Safari only re-reads its top bar colour if it changed before the dialog opened, so the open waits two frames.
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let id = requestAnimationFrame(() => (id = requestAnimationFrame(() => setOpen(true))));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    // md-dialog hands focus back to what opened it; after a mouse close that would light a keyboard focus ring there.
    let pointer = false;
    const down = () => (pointer = true);
    const key = () => (pointer = false);
    const closed = () => {
      if (pointer) (document.activeElement as HTMLElement | null)?.blur();
      latest.current();
    };
    d.addEventListener("pointerdown", down);
    d.addEventListener("keydown", key);
    d.addEventListener("closed", closed);
    return () => {
      d.removeEventListener("pointerdown", down);
      d.removeEventListener("keydown", key);
      d.removeEventListener("closed", closed);
    };
  }, []);

  return (
    <md-dialog ref={ref} open={open} className={small ? "small" : narrow ? "narrow" : "wide"} aria-label={title}>
      <div slot="headline" className="dlg-h">
        {icon && <IconBadge icon={icon} size={44} tone={tone ?? "pc"} />}
        <span className="dlg-t">{title}</span>
        <IconButton onClick={() => ref.current?.close()} aria-label="Close" icon={<Icon>close</Icon>} />
      </div>
      <div slot="content" className="dlg-b">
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
        {children}
      </div>
      {footer && (
        <div slot="actions" className="dlg-f">
          {footer}
        </div>
      )}
    </md-dialog>
  );
}
