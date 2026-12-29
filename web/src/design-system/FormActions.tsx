import { Button } from "@dimwitlabs/youdimwit";
export function FormActions({ label, onCancel, busy, disabled }: { label: string; onCancel: () => void; busy?: boolean; disabled?: boolean }) {
  return (
    <div className="acts">
      <Button type="submit" disabled={busy || disabled}>
        {label}
      </Button>
      <Button variant="text" type="button" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}
