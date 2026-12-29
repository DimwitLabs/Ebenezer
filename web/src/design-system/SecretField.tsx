import { SecretField as KitSecretField } from "@dimwitlabs/youdimwit";

import { useConfirm } from "./Confirm";

export interface SecretState {
  set: boolean;
}

interface Props {
  label: string;
  state: SecretState;
  value: string;
  onChange: (v: string) => void;
  onRemove: () => void;
  disabled?: boolean;
  placeholder?: string;
}

// Secrets are write-only: the server never sends them back, only whether one is set.
export default function SecretField({ label, state, value, onChange, onRemove, disabled, placeholder }: Props) {
  const [confirm, confirmDialog] = useConfirm();
  const remove = async () => {
    if (await confirm({ title: `Remove the saved ${label.toLowerCase()}?`, message: "Anything that uses it stops working until a new one is saved.", action: "Remove" })) onRemove();
  };
  return (
    <>
      <KitSecretField
        className="fld"
        label={label}
        saved={state.set}
        value={value}
        disabled={disabled}
        onChange={onChange}
        onRemove={remove}
        placeholder={state.set ? "Leave empty to keep the saved one" : placeholder}
        supporting={state.set ? undefined : "I keep it sealed once saved and never show it again."}
      />
      {confirmDialog}
    </>
  );
}
