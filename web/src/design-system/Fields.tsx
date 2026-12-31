import { Select as KitSelect, Switch, TextField as KitTextField, Tooltip } from "@dimwitlabs/youdimwit";
import { useState, type ChangeEvent, type FormEvent, type HTMLInputTypeAttribute, type InputHTMLAttributes, type KeyboardEvent, type TextareaHTMLAttributes } from "react";

import { grouped } from "../lib/format";

// Safari reports isComposing false on the Enter that picks an IME candidate, but still sends keyCode 229 for it.
export function composing(e: KeyboardEvent) {
  return e.nativeEvent.isComposing || e.keyCode === 229;
}

type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "prefix"> & {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  info?: string;
  type?: HTMLInputTypeAttribute | "textarea";
  rows?: number;
};

// A real button, so a click on it inside a field's label is not passed on to the field.
export function Info({ text }: { text: string }) {
  return (
    <Tooltip text={text}>
      <button type="button" className="tip-at info" aria-label="More about this">
        <span className="ms" aria-hidden="true">
          info
        </span>
      </button>
    </Tooltip>
  );
}

export function Label({ text, info }: { text: string; info?: string }) {
  return (
    <span className="flabel">
      {text}
      {info && <Info text={info} />}
    </span>
  );
}

type Box = HTMLInputElement | HTMLTextAreaElement;

// A field with no label of its own still gets one for the kit, kept out of sight; the info mark rides in the label.
// The length limit is kept here, not on the input, so its counter shows only as the limit nears and rows of fields stay level.
export function TextField({ value, onChange, label, className, info, type, rows, maxLength, "aria-label": ariaLabel, ...rest }: TextFieldProps) {
  const [invalid, setInvalid] = useState("");
  const [typing, setTyping] = useState(false);
  const field = {
    label: (label && info ? <Label text={label} info={info} /> : (label ?? ariaLabel ?? "")) as string,
    // Named without the info button that sits in its label.
    "aria-label": label ? info && label : ariaLabel,
    variant: "soft" as const,
    compact: true,
    className: `fld${label ? "" : " bare"}${className ? ` ${className}` : ""}`,
    error: invalid || undefined,
    supporting: maxLength !== undefined && value.length >= maxLength * 0.8 ? `${value.length} / ${maxLength}` : undefined,
    // A number shows its commas only while the field is not being typed in, so typing and what is saved stay plain.
    value: !typing && rest.inputMode === "decimal" ? grouped(value) : value,
    onChange: (e: ChangeEvent<Box>) => (setInvalid(""), onChange(e.currentTarget.value.slice(0, maxLength))),
    onFocus: () => setTyping(true),
    onBlur: () => setTyping(false),
    // The browser's own bubble is cancelled so its message shows under the field, like every other error.
    onInvalid: (e: FormEvent<Box>) => {
      const el = e.currentTarget;
      e.preventDefault();
      setInvalid(el.validationMessage);
      const first = el.form && [...el.form.elements].find((x) => "validity" in x && !(x as HTMLInputElement).validity.valid);
      if (!el.form || first === el) el.focus();
    },
  };
  if (type === "textarea") return <KitTextField {...(rest as TextareaHTMLAttributes<HTMLTextAreaElement>)} {...field} multiline textArea rows={rows} />;
  return <KitTextField {...rest} {...field} type={type} />;
}

export interface Option {
  value: string;
  label: string;
  supporting?: string;
  disabled?: boolean;
}

interface SelectProps {
  label?: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
  info?: string;
  "aria-label"?: string;
}

// The kit's label is text only, so one with an info mark is ours and the kit's is hidden.
export function Select({ label, value, options, onChange, disabled, className, info, "aria-label": ariaLabel }: SelectProps) {
  return (
    <div className={`fld${className ? ` ${className}` : ""}`}>
      <KitSelect
        label={label && info ? <Label text={label} info={info} /> : (label ?? ariaLabel ?? "")}
        variant="soft"
        compact
        aria-label={info && label}
        className={label ? undefined : "own-label"}
        value={value}
        options={options}
        onChange={onChange}
        disabled={disabled}
      />
    </div>
  );
}

interface SwitchRowProps {
  checked: boolean;
  onChange: (v: boolean) => void;
  title: string;
  detail?: string;
  disabled?: boolean;
}

export function SwitchRow({ checked, onChange, title, detail, disabled }: SwitchRowProps) {
  return (
    <label className="switch ydw-state">
      <span className="t">
        <b>{title}</b>
        {detail && <span className="s">{detail}</span>}
      </span>
      <Switch checked={checked} disabled={disabled} onChange={(e) => onChange(e.currentTarget.checked)} />
    </label>
  );
}
