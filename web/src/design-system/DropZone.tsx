import { DropZone as KitDropZone } from "@dimwitlabs/youdimwit";
import type { ReactNode } from "react";

export function DropZone({ icon, title, hint, accept, busy, onFile }: { icon: string; title: ReactNode; hint: ReactNode; accept: string; busy?: boolean; onFile: (f: File) => void }) {
  return <KitDropZone badge="none" icon={icon} title={title} hint={hint} accept={accept} busy={busy} busyLabel="Reading" onFiles={(files) => files[0] && onFile(files[0])} />;
}
