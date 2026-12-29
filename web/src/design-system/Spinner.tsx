import { CircularProgress, LoadingIndicator } from "@dimwitlabs/youdimwit";

// The kit's loading shape starts at 24px; a smaller one, as inside a button, is a plain ring in the text colour.
export default function Spinner({ size = 48, label = "Loading", className }: { size?: number; label?: string; className?: string }) {
  if (size < 24) return <CircularProgress size={size} thickness={2.5} track={false} aria-label={label} className={className} />;
  return <LoadingIndicator size={size} aria-label={label} className={className} />;
}

export function Wait({ text }: { text?: string }) {
  return (
    <div className="wait">
      <Spinner label={text} />
      {text && <span className="help">{text}</span>}
    </div>
  );
}
