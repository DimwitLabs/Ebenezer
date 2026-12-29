import { ColourPicker as KitColourPicker, type Colour } from "@dimwitlabs/youdimwit";

export type { Colour };

const COLOURS: Colour[] = [
  { value: "#006c4b", name: "Ledger green" },
  { value: "#0061a4", name: "Blue" },
  { value: "#006a6a", name: "Teal" },
  { value: "#6750a4", name: "Purple" },
  { value: "#9c4146", name: "Red brown" },
  { value: "#7d5700", name: "Amber" },
  { value: "#984061", name: "Pink" },
  { value: "#535f70", name: "Slate" },
];

// A fixed set of colours leaves out the custom picker.
export function ColourPicker({ value, onChange, colours }: { value: string; onChange: (value: string) => void; colours?: Colour[] }) {
  return <KitColourPicker label="Colour" colours={colours ?? COLOURS} value={value} onChange={onChange} custom={!colours} />;
}
