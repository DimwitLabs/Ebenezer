import { LinearProgress } from "@dimwitlabs/youdimwit";

export default function Progress({ done, total, label, className }: { done: number; total: number; label: string; className?: string }) {
  return (
    <LinearProgress value={total > 0 ? Math.min(1, Math.max(0, done / total)) : 0} wavy wavelength={20} amplitude={2.25} aria-label={label} className={`prog${className ? ` ${className}` : ""}`} />
  );
}
