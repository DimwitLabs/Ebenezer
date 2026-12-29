import { Banner } from "@dimwitlabs/youdimwit";
import type { ReactNode } from "react";

/** A tinted strip inside a form or card: an icon, a bold line, a sentence and an optional action, which drops under the text on a phone. */
export function Band({ icon, title, tone = "plain", action, children }: { icon: string; title: ReactNode; tone?: "plain" | "note"; action?: ReactNode; children?: ReactNode }) {
  return (
    <Banner icon={icon} title={title} tone={tone === "note" ? "tertiary" : "neutral"} action={action}>
      {children}
    </Banner>
  );
}
