import { Button } from "@dimwitlabs/youdimwit";
import { useState } from "react";

import { post, type AILevel, type Portfolio } from "../lib/api";
import { andList } from "../lib/format";
import { useSession } from "../lib/session";
import { Band } from "../design-system/Band";
import { ToggleChips } from "../design-system/Chips";
import Dialog from "../design-system/Dialog";
import { DialogActions } from "../design-system/DialogActions";
import { TextField } from "../design-system/Fields";
import { LevelButtons, levelName, morePrivate } from "./AIPicker";

/** Makes a grouped portfolio: one read-only view of several portfolios, each kind merged into one section. */
export default function GroupDialog({ onClose }: { onClose: () => void }) {
  const { portfolios, refresh, choose } = useSession();
  const own = portfolios.filter((p) => !p.settings.parts?.length);
  const [name, setName] = useState("");
  const [parts, setParts] = useState<string[]>([]);
  // Until a level is picked, the group follows the most private portfolio in it.
  const [chosen, setChosen] = useState<AILevel | null>(null);
  const picked = own.filter((p) => parts.includes(p.id));
  const lowest = picked.reduce<AILevel>((low, p) => (morePrivate(p.settings.ai, low) ? p.settings.ai : low), "all");
  const level = chosen ?? lowest;
  const stricter = picked.filter((p) => morePrivate(p.settings.ai, level)).map((p) => p.name);
  const setters = picked.filter((p) => p.settings.ai === lowest).map((p) => p.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const made = await post<Portfolio>("/portfolios", { name: name.trim(), parts, ai: level });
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
      <p className="sentence">One read-only view of several portfolios, each row saying whose it is.</p>
      <TextField label="Name" value={name} onChange={setName} placeholder="Household" maxLength={80} autoFocus />
      <ToggleChips
        label="Portfolios to group"
        options={own.map((p) => [p.id, p.name])}
        on={(id) => parts.includes(id)}
        onPick={(id) => setParts((ps) => (ps.includes(id) ? ps.filter((x) => x !== id) : [...ps, id]))}
      />
      <LevelButtons value={level} onChange={setChosen} />
      {picked.length >= 2 && !stricter.length && level === lowest && (
        <p className="help">
          Suggested, as {andList(setters)} {setters.length > 1 ? "are" : "is"} set to {levelName(lowest)}.
        </p>
      )}
      {stricter.length > 0 && (
        <Band
          icon="warning"
          tone="note"
          title={`${andList(stricter)} ${stricter.length > 1 ? "Are" : "Is"} More Private Than This`}
          action={
            <Button variant="tonal" onClick={() => setChosen(null)}>
              Use {levelName(lowest)}
            </Button>
          }
        >
          In this view {stricter.length > 1 ? "their" : "its"} holdings would go to the AI too.
        </Band>
      )}
    </Dialog>
  );
}
