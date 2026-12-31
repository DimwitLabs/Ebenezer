import { FieldGroup } from "@dimwitlabs/youdimwit";
import type { ReactNode } from "react";

export function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <FieldGroup className="group" label={label}>
      {children}
    </FieldGroup>
  );
}
