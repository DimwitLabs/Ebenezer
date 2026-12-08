import type { Page } from "../src/lib/cas";

export class PasswordNeeded extends Error {}

// A real PDF becomes the demo's pretend CAS; a plain-text file stands in for a statement Ebenezer has no reader for.
export async function readPages(data: ArrayBuffer): Promise<Page[]> {
  const text = new TextDecoder().decode(data);
  if (text.startsWith("%PDF")) return [];
  return [text.split("\n").filter((l) => l.trim()).map((l, i) => ({ text: l.trim(), baseline: 800 - i * 12, glyphs: [] }))];
}
