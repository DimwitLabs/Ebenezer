import { EmptyState } from "@dimwitlabs/youdimwit";
import type { ReactNode } from "react";

export function Empty({ icon, title, line, inline, children }: { icon: string; title: ReactNode; line?: ReactNode; inline?: boolean; children?: ReactNode }) {
  return <EmptyState badge="tile" icon={icon} title={title} line={line} inline={inline} action={children} />;
}
