import { PageHeader } from "@dimwitlabs/youdimwit";
import type { ReactNode } from "react";

export function PageHead({ title, status, className, children }: { title: ReactNode; status?: ReactNode; className?: string; children?: ReactNode }) {
  return <PageHeader className={`head${className ? ` ${className}` : ""}`} title={title} subtitle={status} actions={children} />;
}
