import { useState } from "react";

import { setAcknowledged, type Summary } from "../lib/api";
import { date } from "../lib/format";
import { usePortfolio, useSession } from "../lib/session";
import Dialog from "../design-system/Dialog";
import { Empty } from "../design-system/Empty";
import { SwitchRow, TextField } from "../design-system/Fields";
import { useSnack } from "../design-system/Snack";
import SeesDialog from "./SeesDialog";

export interface Note {
  icon: string;
  text: string;
  action?: { label: string; onClick: () => void };
}

function Go({ action }: { action?: Note["action"] }) {
  if (!action) return null;
  return (
    <md-icon-button className="note-go" onClick={action.onClick} aria-label={action.label} title={action.label}>
      <md-icon>arrow_forward</md-icon>
    </md-icon-button>
  );
}

// The same tip with newer figures is still the same tip, as the server has it.
const shape = (text: string) =>
  text
    .replace(/\d[\d.,]*/g, "#")
    .trim()
    .toLowerCase();

// Reminders come round again with a new date, so they are never acknowledged, as the server has it.
const dated = (icon: string) => ["event", "event_busy", "newspaper"].includes(icon);

/** Leaves out the tips this portfolio has acknowledged, at once and before the notes are next written. */
export function useUnheard() {
  const heard = new Set((usePortfolio().settings.acknowledged ?? []).map((a) => shape(a.text)));
  return <T extends { icon: string; text: string }>(lines: T[]) => lines.filter((l) => dated(l.icon) || !heard.has(shape(l.text)));
}

function AckDialog({ tips, onClose }: { tips: string[]; onClose: () => void }) {
  const p = usePortfolio();
  const { replace } = useSession();
  const say = useSnack();
  const [chosen, setChosen] = useState<string[]>(tips.length === 1 ? tips : []);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const before = p.settings.acknowledged ?? [];
  const save = async () => {
    setBusy(true);
    try {
      replace(await setAcknowledged(p.id, [...before, ...chosen.map((text) => ({ text, comment: comment.trim() }))]));
      onClose();
      say(chosen.length === 1 ? "I won't raise that again" : "I won't raise those again", false, {
        label: "Undo",
        run: () => void setAcknowledged(p.id, before).then(replace, (e: Error) => say(e.message, true)),
      });
    } catch (e) {
      say((e as Error).message, true);
      setBusy(false);
    }
  };
  return (
    <Dialog
      title="Acknowledge Tips"
      icon="back_hand"
      narrow
      onClose={onClose}
      footer={
        <>
          <md-text-button onClick={onClose}>Cancel</md-text-button>
          <md-filled-button onClick={save} disabled={busy || chosen.length === 0}>
            Acknowledge
          </md-filled-button>
        </>
      }
    >
      <p className="help">Pick what you've heard enough of. I won't raise it again, even as its figures change. You can bring it back in Settings, under Ebenezer.</p>
      <div className="ack-tips">
        {tips.map((t) => (
          <SwitchRow key={t} checked={chosen.includes(t)} onChange={(on) => setChosen(on ? [...chosen, t] : chosen.filter((x) => x !== t))} title={t} />
        ))}
      </div>
      <TextField type="textarea" rows={2} label="Your reply, if you have one" value={comment} onChange={setComment} maxLength={300} placeholder="It's the flat I live in" />
    </Dialog>
  );
}

export function EbenezerNote({
  lead,
  quiet,
  action,
  lines,
  ack,
  sees,
  writing,
  signoff,
  meta,
  className = "",
}: {
  lead: string;
  quiet?: string;
  action?: Note["action"];
  lines: Note[];
  /** Which lines can be acknowledged: the points, or the lead too where it is itself a tip. */
  ack?: "lines" | "all";
  sees?: string;
  writing?: boolean;
  signoff?: string;
  meta: string;
  className?: string;
}) {
  const [seeing, setSeeing] = useState(false);
  const [acking, setAcking] = useState(false);
  const tips = writing || quiet ? [] : [...(ack === "all" ? [lead] : []), ...lines.filter((l) => !dated(l.icon)).map((l) => l.text)];
  return (
    <div className={`card notecard ${className}`.trim()}>
      <div className="note-h">
        <img src="/favicon.svg" alt="" />
        <div>
          <b>Ebenezer's note</b>
          <span>{meta}</span>
        </div>
        {ack && tips.length > 0 && (
          <md-icon-button className="note-see note-ack" onClick={() => setAcking(true)} aria-label="Acknowledge tips" title="Acknowledge tips, so I stop raising them">
            <md-icon>back_hand</md-icon>
          </md-icon-button>
        )}
        <md-icon-button className="note-see" onClick={() => setSeeing(true)} aria-label="What Ebenezer sees" title="What Ebenezer sees">
          <md-icon>visibility</md-icon>
        </md-icon-button>
      </div>
      {writing ? (
        <Empty icon="edit_note" title="Writing This Note" line="I'm reading your ledger. My note appears here in a moment." />
      ) : quiet ? (
        <Empty icon="done_all" title={quiet} />
      ) : (
        <div className="note-lead">
          <p>{lead}</p>
          <Go action={action} />
        </div>
      )}
      {!writing && lines.length > 0 && (
        <ul className="note-list">
          {lines.map((l) => (
            <li key={l.text}>
              <span className="ms" aria-hidden="true">
                {l.icon}
              </span>
              <span>{l.text}</span>
              <Go action={l.action} />
            </li>
          ))}
        </ul>
      )}
      {!writing && signoff && <p className="note-foot">{signoff}</p>}
      {acking && <AckDialog tips={tips} onClose={() => setAcking(false)} />}
      {seeing && <SeesDialog help="The plain text sent to the model to write this note, along with your instructions from Settings." text={sees ?? null} written onClose={() => setSeeing(false)} />}
    </div>
  );
}

const PRICED = ["market", "nav", "gold"];

// The sign-off stays on Today, said once rather than on every tab.
export function Notes({ id, summary, onOpen }: { id: string; summary: Summary; onOpen?: (section: string) => void }) {
  const tab = summary.tabNotes[id] ?? { lines: [] };
  const unheard = useUnheard();
  const name = (sid: string) => summary.sectionList.find((s) => s.id === sid)?.name ?? "section";
  const notes: Note[] = unheard(tab.lines).map((l) => ({
    icon: l.icon,
    text: l.text,
    action: l.section && onOpen ? { label: `Open ${name(l.section)}`, onClick: () => onOpen(l.section!) } : undefined,
  }));
  const [first, ...rest] = notes;
  const quiet = first ? undefined : (tab.quiet ?? "Nothing here needs you.");
  const valuation = summary.sectionList.find((s) => s.id === id)?.valuation;
  const priced = !valuation || PRICED.includes(valuation);
  return (
    <EbenezerNote
      className="s4"
      lead={first?.text ?? ""}
      quiet={quiet}
      action={first?.action}
      lines={rest}
      ack={first && dated(first.icon) ? "lines" : "all"}
      sees={tab.sees}
      writing={tab.writing}
      meta={priced ? (summary.pricedOn ? `Prices from ${date(summary.pricedOn)}` : "No prices fetched yet") : "From your rows"}
    />
  );
}
