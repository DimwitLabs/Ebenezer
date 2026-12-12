type Mapping = Record<string, string>;

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * What a tidy script needs after the person went back and matched columns differently. "same" when nothing moved. "rerun" when the script
 * never touches what moved, so it still applies to the new rows. "ask" when it reads or writes a field or column that moved, or when a
 * newly matched field has rows the script was never written to repair; only then is a new script worth a model call.
 */
export function remapped(code: string, before: Mapping, after: Mapping, bad: Set<string>): "same" | "rerun" | "ask" {
  const moved = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => (before[k] ?? "") !== (after[k] ?? ""));
  if (moved.length === 0) return "same";
  // helpers.date is the script's own tool, not the row's date field.
  const reads = (key: string) => new RegExp(`(?<!helpers)\\.${escaped(key)}\\b|["'\`]${escaped(key)}["'\`]|\\b${escaped(key)}\\s*:`).test(code);
  const names = (header?: string) => !!header && code.includes(header);
  return moved.some((k) => reads(k) || names(before[k]) || names(after[k]) || bad.has(k)) ? "ask" : "rerun";
}
