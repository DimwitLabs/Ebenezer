import { MiddleTruncate } from "@dimwitlabs/youdimwit";

// Long names are cut in the middle, the way macOS does, so both the start and the end stay readable.
export function Middle({ text }: { text: string }) {
  return <MiddleTruncate text={text} tail={8} />;
}
