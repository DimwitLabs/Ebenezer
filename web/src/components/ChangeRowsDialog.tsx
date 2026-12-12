import { useState } from "react";

import Dialog from "../design-system/Dialog";
import { DialogActions } from "../design-system/DialogActions";
import { Select, TextField } from "../design-system/Fields";
import { useSnack } from "../design-system/Snack";
import { post, type Section } from "../lib/api";
import { plural } from "../lib/format";

const KEEP = "Keep as is";

export default function ChangeRowsDialog({ section, ids, onClose, onDone }: { section: Section; ids: string[]; onClose: () => void; onDone: () => void }) {
  const say = useSnack();
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const data = Object.fromEntries(Object.entries(values).filter(([, v]) => v.trim() !== ""));
  const set = section.fields.filter((f) => f.key in data);
  const rows = plural(ids.length, "row");
  const label = set.length === 0 ? `Change ${rows}` : set.length === 1 ? `Set ${set[0].label} on ${rows}` : `Change ${set.length} fields on ${rows}`;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await post(`/sections/${section.id}/rows/change`, { ids, data });
      say(`${rows} changed`);
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={`Change ${ids.length === 1 ? "1 Row" : `${ids.length} Rows`}`}
      icon="edit"
      onClose={onClose}
      narrow
      footer={<DialogActions onCancel={onClose} label={label} onClick={save} disabled={set.length === 0} busy={busy} />}
    >
      <p className="help">Fill in only what should change. Anything left empty stays as it is in each row.</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="fields2">
        {section.fields.map((f) => {
          const value = values[f.key] ?? "";
          const onChange = (v: string) => setValues((s) => ({ ...s, [f.key]: v }));
          return f.type === "choice" ? (
            <Select key={f.key} label={f.label} value={value} onChange={onChange} options={[{ value: "", label: KEEP }, ...(f.choices ?? []).map((c) => ({ value: c, label: c }))]} />
          ) : (
            <TextField
              key={f.key}
              label={f.label}
              type={f.type === "date" ? "date" : "text"}
              inputMode={f.type === "number" || f.type === "money" || f.type === "percent" ? "decimal" : undefined}
              value={value}
              onChange={onChange}
              placeholder={KEEP}
            />
          );
        })}
      </div>
    </Dialog>
  );
}
