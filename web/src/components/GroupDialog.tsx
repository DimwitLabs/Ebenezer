import { useState } from "react";

import { post, type Portfolio } from "../lib/api";
import { useSession } from "../lib/session";
import { ToggleChips } from "../design-system/Chips";
import Dialog from "../design-system/Dialog";
import { DialogActions } from "../design-system/DialogActions";
import { TextField } from "../design-system/Fields";

/** Makes a grouped portfolio: one read-only view of several portfolios, each kind merged into one section. */
export default function GroupDialog({ onClose }: { onClose: () => void }) {
  const { portfolios, refresh, choose } = useSession();
  const own = portfolios.filter((p) => !p.settings.parts?.length);
  const [name, setName] = useState("");
  const [parts, setParts] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const made = await post<Portfolio>("/portfolios", { name: name.trim(), parts });
      await refresh();
      choose(made.id);
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Dialog
      title="New grouped portfolio"
      icon="join"
      narrow
      onClose={onClose}
      footer={<DialogActions note="" busy={busy} icon="join" label="Group them" onClick={() => void save()} disabled={!name.trim() || parts.length < 2} />}
    >
      {error && <p className="error">{error}</p>}
      <p className="sentence">
        One view of several portfolios: their stocks in one list, their funds in another, and so on, each row saying whose it is. It only reads; you change rows in the portfolio they come from.
      </p>
      <TextField label="Name" value={name} onChange={setName} placeholder="Household" maxLength={80} autoFocus />
      <p className="label gap">Portfolios to group</p>
      <ToggleChips
        label="Portfolios to group"
        options={own.map((p) => [p.id, p.name])}
        on={(id) => parts.includes(id)}
        onPick={(id) => setParts((ps) => (ps.includes(id) ? ps.filter((x) => x !== id) : [...ps, id]))}
      />
    </Dialog>
  );
}
