import { Button, Icon } from "@dimwitlabs/youdimwit";
import type { ReactNode } from "react";

interface Props {
  note?: ReactNode;
  remove?: { label: string; onClick: () => void };
  onBack?: () => void;
  onCancel?: () => void;
  cancel?: string;
  label?: ReactNode;
  icon?: string;
  onClick?: () => void;
  disabled?: boolean;
  busy?: boolean;
  danger?: boolean;
  children?: ReactNode;
}

export function DialogActions({ note, remove, onBack, onCancel, cancel = "Cancel", label, icon, onClick, disabled, busy, danger, children }: Props) {
  return (
    <>
      {note !== undefined && <span className="l">{note}</span>}
      {remove && (
        <Button variant="text" className="l" tone="danger" onClick={remove.onClick}>
          {remove.label}
        </Button>
      )}
      {onBack && (
        <Button variant="text" onClick={onBack} disabled={busy}>
          Back
        </Button>
      )}
      {onCancel && (
        <Button variant="text" onClick={onCancel}>
          {cancel}
        </Button>
      )}
      {children}
      {label && (
        <Button tone={danger ? "danger" : undefined} onClick={onClick} disabled={busy || disabled} icon={icon && <Icon>{icon}</Icon>}>
          {label}
        </Button>
      )}
    </>
  );
}
