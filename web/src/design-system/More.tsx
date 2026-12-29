import { Button, Icon } from "@dimwitlabs/youdimwit";
import { useState, type ReactNode } from "react";

export function More({ label, children, open: start = false }: { label: string; children: ReactNode; open?: boolean }) {
  const [open, setOpen] = useState(start);
  return (
    <div className={`more${open ? " open" : ""}`}>
      <Button variant="text" onClick={() => setOpen(!open)} aria-expanded={open} icon={<Icon>{open ? "expand_less" : "expand_more"}</Icon>}>
        {label}
      </Button>
      {open && <div className="more-b">{children}</div>}
    </div>
  );
}
