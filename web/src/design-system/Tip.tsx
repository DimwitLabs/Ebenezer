import { Tooltip } from "@dimwitlabs/youdimwit";
import type { ReactNode } from "react";

export default function Tip({ text, children, className, focusable = true }: { text: string; children: ReactNode; className?: string; focusable?: boolean }) {
  return (
    <Tooltip text={text}>
      <span className={`tip-at${className ? ` ${className}` : ""}`} tabIndex={focusable ? 0 : undefined}>
        {children}
      </span>
    </Tooltip>
  );
}
