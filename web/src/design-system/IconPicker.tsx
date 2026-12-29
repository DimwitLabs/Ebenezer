import { IconPicker as KitIconPicker } from "@dimwitlabs/youdimwit";

export function IconPicker({ icons, value, onChange }: { icons: string[]; value: string; onChange: (icon: string) => void }) {
  return <KitIconPicker aria-label="Icon" className="icons" icons={icons} value={value} onChange={onChange} />;
}
