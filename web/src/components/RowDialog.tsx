import { Button, Icon } from "@dimwitlabs/youdimwit";
import { useRef, useState, type FormEvent } from "react";

import { ApiError, isNoAI, post, put, type Field, type MetalRates, type Row, type RowRead, type Section } from "../lib/api";
import { Band } from "../design-system/Band";
import Chat, { ChatError, Mine, Stage, Theirs, Thinking } from "../design-system/Chat";
import Dialog from "../design-system/Dialog";
import { DialogActions } from "../design-system/DialogActions";
import { Select, TextField } from "../design-system/Fields";
import { Segmented } from "../design-system/Segmented";
import { useSnack } from "../design-system/Snack";
import SecurityField, { SEARCHED } from "./SecurityField";
import { bondFacts } from "../lib/bonds";
import { metalSays } from "../lib/bullion";
import { amount, date, money, qty, sentence } from "../lib/format";
import { useLoad } from "../lib/hooks";
import { usePortfolio } from "../lib/session";

interface Props {
  section: Section;
  row: Row | null;
  onClose: () => void;
  onDone: () => void;
  /** A row was added while the dialog stays open for the next one. */
  onAdded?: () => void;
}

type Values = Record<string, string>;

function Input({ field, value, onChange }: { field: Field; value: string; onChange: (v: string) => void }) {
  if (field.type === "choice") {
    const choices = (field.choices ?? []).map((c) => ({ value: c, label: c }));
    return (
      <Select
        label={field.required ? `${field.label}*` : field.label}
        value={value}
        onChange={onChange}
        options={field.required ? choices : [{ value: "", label: "Not marked" }, ...choices]}
        info={field.info ?? (field.key === "metal" ? "Unmarked rows count as 24 karat gold." : undefined)}
      />
    );
  }
  return (
    <TextField
      label={field.label}
      type={field.type === "date" ? "date" : "text"}
      inputMode={field.type === "number" || field.type === "money" || field.type === "percent" ? "decimal" : undefined}
      value={value}
      onChange={onChange}
      required={field.required}
      placeholder={field.type === "date" ? undefined : field.example && `e.g. ${field.example}`}
      info={field.info}
    />
  );
}

function shown(field: Field, v: string): string {
  const n = amount(v);
  if (field.type === "date") return date(v);
  // A card's choices are stored in lower case ("credit", "visa").
  if (field.type === "choice") return v.charAt(0).toUpperCase() + v.slice(1);
  if (n === null) return v;
  return field.type === "money" ? money(n) : field.type === "percent" ? `${qty(n)}%` : field.type === "number" ? qty(n) : v;
}

type Entry = { kind: "me"; text: string } | { kind: "eb"; read: RowRead; added?: boolean } | { kind: "err"; text: string };

interface TellProps {
  /** Where a line is posted to be read. */
  chat: string;
  fields: Field[];
  /** What is shown before adding, as in "the row for Stocks" or "the card". */
  what: string;
  added: string;
  /** Saves the row that was read; what it throws is shown, and the row stays open to change. */
  add: (row: Values) => Promise<void>;
  onForm: (row: Values) => void;
  onNoAI: (why: string) => void;
}

/** Add something by saying it: each line is read into a row, shown before anything is saved, and changed by the next line. */
export function TellRow({ chat, fields, what, added, add: save, onForm, onNoAI }: TellProps) {
  const say = useSnack();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const last = [...entries].reverse().find((x): x is Extract<Entry, { kind: "eb" }> => x.kind === "eb");
  // Only a row not yet added is still open to change; after that the next line starts a new one.
  const pending = last && !last.added ? last.read.row : undefined;
  const choice = fields.find((f) => f.choices?.length);
  const other = choice?.choices?.find((c) => c !== pending?.[choice.key]);

  const send = async (text: string) => {
    setEntries((xs) => [...xs, { kind: "me", text }]);
    setDraft("");
    setBusy(true);
    try {
      const read = await post<RowRead>(chat, { message: text, row: pending });
      setEntries((xs) => [...xs, { kind: "eb", read }]);
    } catch (err) {
      if (isNoAI(err)) return onNoAI((err as Error).message);
      setEntries((xs) => [...xs, { kind: "err", text: err instanceof ApiError && err.status === 429 ? "That's a lot of messages at once. Give me a minute." : sentence((err as Error).message) }]);
      setDraft(text);
    } finally {
      setBusy(false);
    }
  };

  const add = async (i: number, row: Values) => {
    setBusy(true);
    try {
      await save(row);
      setEntries((xs) => xs.map((x, j) => (j === i && x.kind === "eb" ? { ...x, added: true } : x)));
    } catch (err) {
      say((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Chat
      className="rowchat"
      fresh="Nothing is added until you say so."
      started={entries.length > 0}
      stage={<Stage heading="What are you adding?" text={`Say it in a line, the way you would to a friend. I'll show you ${what} before anything is added.`} starters={[]} onStarter={setDraft} />}
      placeholder={entries.length === 0 ? "Describe it in a line" : pending && other ? `A change, like “make it ${other}”` : other ? `Another one, or “make it ${other}”` : "Another one"}
      draft={draft}
      setDraft={setDraft}
      onSend={(t) => void send(t)}
      busy={busy}
      focus={1}
    >
      {entries.map((x, i) => {
        if (x.kind === "me") return <Mine key={i} text={x.text} />;
        if (x.kind === "err") return <ChatError key={i} text={x.text} />;
        const filled = fields.filter((f) => x.read.row[f.key]);
        const live = x === last && !x.added && !busy;
        return (
          <Theirs
            key={i}
            text={x.read.reply}
            after={
              x.added ? (
                <p className="saved">
                  <span className="ms" aria-hidden="true">
                    check_circle
                  </span>
                  {added}
                </p>
              ) : (
                live &&
                filled.length > 0 && (
                  <div className="chatacts">
                    {x.read.ready && (
                      <Button variant="tonal" onClick={() => void add(i, x.read.row)} icon={<Icon>done</Icon>}>
                        Add it
                      </Button>
                    )}
                    <Button variant="text" onClick={() => onForm(x.read.row)}>
                      Edit in the form
                    </Button>
                  </div>
                )
              )
            }
          >
            {filled.length > 0 && (
              <div className="rowcard">
                {filled.map((f) => (
                  <div key={f.key}>
                    <span>{f.label}</span>
                    <b>{shown(f, x.read.row[f.key])}</b>
                  </div>
                ))}
              </div>
            )}
          </Theirs>
        );
      })}
      {busy && <Thinking label="Reading it" />}
    </Chat>
  );
}

export default function RowDialog({ section, row, onClose, onDone, onAdded }: Props) {
  const say = useSnack();
  const { settings } = usePortfolio();
  const [values, setValues] = useState<Values>(() => Object.fromEntries(section.fields.map((f) => [f.key, row ? String(row.data[f.key] ?? "") : ""])));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [how, setHow] = useState<"tell" | "form">("tell");
  // Set once the server says no model is connected: from then on this is a form, with its reason shown once.
  const [noAI, setNoAI] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const searched = SEARCHED[section.kind];
  // The searched field spans the form, so it leads; the rest still pair up beneath it.
  const fields = searched ? [...section.fields].sort((a, b) => Number(b.key === searched[0]) - Number(a.key === searched[0])) : section.fields;
  const canTell = !row && settings.ai !== "none" && noAI === null;
  const telling = canTell && how === "tell";
  const bullion = section.valuation === "gold";
  const rates = useLoad<MetalRates>(bullion ? "/metals" : null);
  const metal = bullion && !telling ? metalSays(values, rates.data) : {};

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const data = Object.fromEntries(Object.entries(values).filter(([, v]) => v.trim() !== ""));
    try {
      if (row) await put(`/sections/${section.id}/rows/${row.id}`, data);
      else await post(`/sections/${section.id}/rows`, data);
      say(row ? "Row saved" : "Row added");
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={row ? `Edit row in ${section.name}` : `Add to ${section.name}`}
      icon={section.icon}
      onClose={onClose}
      narrow
      footer={telling ? undefined : <DialogActions onCancel={onClose} label={row ? "Save" : "Add"} onClick={() => form.current?.requestSubmit()} busy={busy} />}
    >
      {canTell && (
        <Segmented
          label="How to add"
          value={how}
          onChange={setHow}
          options={[
            ["tell", "Tell me"],
            ["form", "Fill a form"],
          ]}
        />
      )}
      {telling ? (
        <TellRow
          chat={`/sections/${section.id}/rows/chat`}
          fields={section.fields}
          what={`the row for ${section.name}`}
          added={`Added to ${section.name}`}
          add={async (read) => {
            await post(`/sections/${section.id}/rows`, read);
            say("Row added");
            (onAdded ?? onDone)();
          }}
          onForm={(read) => (setValues((s) => ({ ...s, ...read })), setHow("form"))}
          onNoAI={setNoAI}
        />
      ) : (
        <form ref={form} className="rowform" onSubmit={submit}>
          {noAI && <p className="help">{sentence(noAI)}</p>}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="fields2">
            {fields.map((f) =>
              searched && f.key === searched[0] ? (
                <SecurityField
                  key={f.key}
                  kind={searched[1]}
                  field={f}
                  value={values[f.key] ?? ""}
                  onChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))}
                  matched={!!row?.data.isin}
                  onPick={(found) =>
                    setValues((s) => ({
                      ...s,
                      [f.key]: searched[1] === "fund" ? found.name : found.symbol || found.bseCode || found.name,
                      isin: found.isin,
                      ...(searched[1] === "bond" ? Object.fromEntries(Object.entries(bondFacts(found)).filter(([, v]) => v)) : {}),
                    }))
                  }
                />
              ) : (
                <Input key={f.key} field={f} value={values[f.key] ?? ""} onChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))} />
              ),
            )}
          </div>
          {metal.worth && (
            <Band icon="scale" tone="note" title={metal.worth.title}>
              {metal.worth.line}
            </Band>
          )}
          {metal.then && (
            <Band
              icon="history"
              title="Don't know what you paid?"
              action={
                <Button variant="tonal" type="button" onClick={() => setValues((s) => ({ ...s, cost: String(metal.then!.cost) }))}>
                  Use {money(metal.then.cost)}
                </Button>
              }
            >
              {metal.then.line}
            </Band>
          )}
        </form>
      )}
    </Dialog>
  );
}
