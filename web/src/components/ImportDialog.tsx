import { Button, Icon, IconButton } from "@dimwitlabs/youdimwit";
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";

import { get, post, put, type Expenses, type Field, type Import, type Kind, type Section, type SpendImport, type Template } from "../lib/api";
import { applyMapping, guessMapping, parseCSV, type Table } from "../lib/csv";
import { HISTORIES, sides } from "../lib/history";
import { money, qty } from "../lib/format";
import { useLoad } from "../lib/hooks";
import { check, flipSign, negatives, onlyFields, preview, type Checked, type Preview } from "../lib/rows";
import { usePortfolio, useSession } from "../lib/session";
import { Badge } from "../design-system/Badge";
import Dialog from "../design-system/Dialog";
import { DialogActions } from "../design-system/DialogActions";
import { DropZone } from "../design-system/DropZone";
import { align, FieldValue, shownFields } from "../design-system/FieldCell";
import { Stats } from "../design-system/Stat";
import { Select, SwitchRow, TextField } from "../design-system/Fields";
import { Segmented } from "../design-system/Segmented";
import { ToggleChips } from "../design-system/Chips";
import { useSnack } from "../design-system/Snack";
import FundMatch from "./FundMatch";
import TidyStep, { type Tidied } from "./TidyStep";

export type ImportTarget =
  | { kind: "section"; section: Section; undo?: (imp: Import) => void }
  | { kind: "expenses"; expenses: Expenses; onSaved: (e: Expenses) => void; file?: File }
  | { kind: "cards"; onSaved: (e: Expenses) => void };

interface Props {
  target: ImportTarget;
  onClose: () => void;
  onDone: () => void;
}

const STEPS = ["Bring it in", "Match columns", "Tidy up", "Check and save"];
const BLANK = "\u0000blank";

// Drawing every row of a long import at once hangs the browser, so the table shows a page and offers the rest.
const PAGE = 100;

function RowsTable({ fields, rows, problems }: { fields: Field[]; rows: Record<string, string>[]; problems?: string[] }) {
  const cols = shownFields(fields);
  const [upTo, setUpTo] = useState(PAGE);
  return (
    <div className="tw">
      <table className="dt">
        <thead>
          <tr>
            {problems && <th className="l">Problem</th>}
            {cols.map((f) => (
              <th key={f.key} className={align(f)}>
                {f.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, upTo).map((r, i) => (
            <tr key={i}>
              {problems && <td className="l wrap down">{problems[i]}</td>}
              {cols.map((f) => (
                <td key={f.key} className={align(f)}>
                  <FieldValue field={f} row={r} fields={fields} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > upTo && (
        <Button variant="text" onClick={() => setUpTo((n) => n + PAGE)}>
          Show {Math.min(PAGE, rows.length - upTo)} more of {(rows.length - upTo).toLocaleString("en-IN")}
        </Button>
      )}
    </div>
  );
}

interface Choice {
  value: string;
  label: string;
}

function MatchTable({
  title,
  values,
  choices,
  picked,
  onPick,
  statusOf,
}: {
  title: string;
  values: [string, number][];
  choices: (v: string) => Choice[];
  picked: Record<string, string>;
  onPick: (v: string, to: string) => void;
  statusOf: (v: string) => "auto" | "need" | "ign" | "new";
}) {
  const label = { auto: "Matched", need: "Needed", ign: "Empty", new: "New" };
  const tone = { auto: "ok", need: "bad", ign: undefined, new: "new" } as const;
  const open = values.filter(([v]) => !picked[v]);
  return (
    <div>
      <p className="label">{title}</p>
      <div className="tw">
        <table className="dt">
          <thead>
            <tr>
              <th className="l">In the file</th>
              <th>Rows</th>
              <th className="l">Yours</th>
              <th className="l">Status</th>
            </tr>
          </thead>
          <tbody>
            {open.length > 1 && (
              <tr>
                <td className="l">
                  <b>All {open.length} still needed</b>
                </td>
                <td className="num">{open.reduce((a, [, n]) => a + n, 0)}</td>
                <td className="l">
                  <Select
                    className="compact"
                    aria-label={`What all ${open.length} still needed become`}
                    value=""
                    onChange={(to) => to && open.forEach(([v]) => onPick(v, to))}
                    options={[{ value: "", label: "Choose for all" }, ...choices("")]}
                  />
                </td>
                <td />
              </tr>
            )}
            {values.map(([v, n]) => (
              <tr key={v}>
                <td className="l">{v || <span className="faint">Nothing written</span>}</td>
                <td className="num">{n}</td>
                <td className="l">
                  <Select
                    className="compact"
                    aria-label={`What ${v || "nothing written"} becomes`}
                    value={picked[v] ?? ""}
                    onChange={(to) => onPick(v, to)}
                    options={[...(picked[v] ? [] : [{ value: "", label: "Choose one" }]), ...choices(v)]}
                  />
                </td>
                <td className="l">
                  <Badge tone={tone[statusOf(v)]}>{label[statusOf(v)]}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const counted = (rows: Record<string, string>[], key: string): [string, number][] => {
  const m = new Map<string, number>();
  for (const r of rows) {
    const v = (r[key] ?? "").trim();
    m.set(v, (m.get(v) ?? 0) + 1);
  }
  return [...m].sort((a, b) => b[1] - a[1]);
};

const low = (s: string) => s.trim().toLowerCase();
// Punctuation aside, so "SBI - Current" is "SBI (Current)".
const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

// A name that fits one card or account is matched; one that fits two, like "Savings", is left for the person.
function guessMethod(e: Expenses, v: string): string | undefined {
  if (!v.trim()) return BLANK;
  const exact = e.methods.filter((m) => plain(m.name) === plain(v) || (m.also && plain(m.also) === plain(v)));
  if (exact.length === 1) return exact[0].name;
  const loose = e.methods.filter((m) => plain(v).includes(plain(m.name)) || plain(m.name).includes(plain(v)) || (m.also && plain(v).includes(plain(m.also))));
  return loose.length === 1 ? loose[0].name : undefined;
}

function BringStep({
  kind,
  exp,
  mine,
  chosen,
  onTemplate,
  file,
  onFile,
  onDropFile,
  pasting,
  setPasting,
  text,
  setText,
  sample,
}: {
  kind: ImportTarget["kind"];
  exp: Expenses | null;
  mine: Template[];
  chosen: Template | null;
  onTemplate: (id: string) => void;
  file: { name: string; rows: number } | null;
  onFile: (f: File) => void;
  onDropFile: () => void;
  pasting: boolean;
  setPasting: (on: boolean) => void;
  text: string;
  setText: (t: string) => void;
  sample: string;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const choose = (ev: ChangeEvent<HTMLInputElement>) => {
    const f = ev.target.files?.[0];
    ev.target.value = "";
    if (f) onFile(f);
  };
  return (
    <>
      {mine.length > 0 && (
        <div className="tplpick">
          <span className="label">Use a template</span>
          <ToggleChips label="Use a template" radio options={mine.map((t) => [t.id, t.name])} on={(id) => chosen?.id === id} onPick={(id) => onTemplate(chosen?.id === id ? "" : id)} />
        </div>
      )}
      <div className="source">
        <div className="source-b">
          {!file && (
            <Segmented
              label="Bring it in from"
              className="mini"
              value={pasting ? "paste" : "file"}
              options={[
                ["file", "File"],
                ["paste", "Paste"],
              ]}
              onChange={(v) => (v === "paste" ? (onDropFile(), setPasting(true)) : (setText(""), setPasting(false)))}
            />
          )}
          {pasting ? (
            <TextField type="textarea" className="paste" aria-label="Rows, with the header row first" rows={8} value={text} onChange={setText} placeholder={sample} spellCheck={false} autoFocus />
          ) : file ? (
            <div className="filerow">
              <input ref={picker} type="file" accept=".csv,text/csv" hidden onChange={choose} />
              <span className="ms" aria-hidden="true">
                description
              </span>
              <span>
                <b>{file.name}</b>
                <span className="help">{file.rows.toLocaleString("en-IN")} rows</span>
              </span>
              <Button variant="text" onClick={() => picker.current?.click()}>
                Choose another
              </Button>
              <IconButton onClick={onDropFile} aria-label="Remove this file" title="Remove" icon={<Icon>close</Icon>} />
            </div>
          ) : (
            <DropZone icon="upload_file" title="Drop a CSV here" hint="or click to choose one" accept=".csv,text/csv" onFile={onFile} />
          )}
        </div>
        <p className="help">
          {kind === "cards"
            ? "credit-cards.csv from an Ebenezer export, or any list of your cards. Cards you already have are skipped."
            : exp
              ? "The CSV export from the app you used before. Any columns work; you match them next."
              : "A CSV from your broker or a spreadsheet. Any columns work; you match them next."}
        </p>
      </div>
      {exp && (
        <div className="tips">
          <div>
            <b>
              <span className="ms" aria-hidden="true">
                search
              </span>
              Finding the export
            </b>
            <p>Most money apps keep it under Settings, as Export, Backup or Download data. Choose CSV if it asks.</p>
          </div>
          <div>
            <b>
              <span className="ms" aria-hidden="true">
                lock
              </span>
              What the AI sees
            </b>
            <p>Only your column names and three made-up rows shaped like yours. No real row leaves this page.</p>
          </div>
          <div>
            <b>
              <span className="ms" aria-hidden="true">
                undo
              </span>
              Nothing is final
            </b>
            <p>Every import shows in the ledger's filter, where it can be removed in one go.</p>
          </div>
        </div>
      )}
    </>
  );
}

const STATUS = { auto: ["ok", "Matched"], set: ["ok", "Set for you"], tidy: ["new", "At Tidy up"], ign: [undefined, "Empty"] } as const;

function MatchStep({
  fields,
  table,
  mapping,
  setMapping,
  matched,
  missing,
  preset,
  exp,
  paidValues,
  catValues,
  paidAs,
  setPaidAs,
  catAs,
  setCatAs,
  unmatched,
  methodChoices,
  catChoices,
  isOwn,
}: {
  fields: Field[];
  table: Table;
  mapping: Record<string, string>;
  setMapping: (f: (m: Record<string, string>) => Record<string, string>) => void;
  matched: Record<string, string>[];
  missing: Field[];
  preset: Record<string, string>;
  exp: Expenses | null;
  paidValues: [string, number][];
  catValues: [string, number][];
  paidAs: Record<string, string>;
  setPaidAs: (f: (m: Record<string, string>) => Record<string, string>) => void;
  catAs: Record<string, string>;
  setCatAs: (f: (m: Record<string, string>) => Record<string, string>) => void;
  unmatched: [string, number][];
  methodChoices: Choice[];
  catChoices: (v: string) => Choice[];
  isOwn: (v: string) => boolean;
}) {
  return (
    <>
      <div className="two">
        <div className="well">
          <div className="tw">
            <table className="dt colmap">
              <thead>
                <tr>
                  <th className="l">Field</th>
                  <th className="l">Your column</th>
                  <th className="l st">Status</th>
                </tr>
              </thead>
              <tbody>
                {fields.map((f) => {
                  const [tone, said] = STATUS[mapping[f.key] ? "auto" : preset[f.key] ? "set" : f.required ? "tidy" : "ign"];
                  return (
                    <tr key={f.key}>
                      <td className="l">
                        {f.label}
                        {f.required && <span className="faint"> *</span>}
                      </td>
                      <td className="l">
                        <Select
                          className="compact"
                          value={mapping[f.key] ?? ""}
                          onChange={(v) => setMapping((m) => ({ ...m, [f.key]: v }))}
                          aria-label={`Column for ${f.label}`}
                          options={[{ value: "", label: preset[f.key] ?? (f.required ? "Work it out at Tidy up" : "Leave empty") }, ...table.headers.map((h) => ({ value: h, label: h }))]}
                        />
                      </td>
                      <td className="l st">
                        <Badge tone={tone}>{said}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        <div className="well">
          <p className="label">First rows, as I'll read them</p>
          <RowsTable fields={fields} rows={matched.slice(0, 5)} />
          {missing.length > 0 && (
            <p className="help warnline">
              <span className="ms" aria-hidden="true">
                auto_awesome
              </span>
              Tidy up will work out {missing.map((f) => f.label).join(" and ")} from your other columns. What it infers rather than reads can be wrong, so check {missing.length === 1 ? "it" : "them"}{" "}
              before you save.
            </p>
          )}
        </div>
      </div>
      {exp && (paidValues.length > 0 || catValues.length > 0) && (
        <div className="two gap">
          {paidValues.length > 0 ? (
            <div className="well">
              <MatchTable
                title="Paid from, matched to your cards and accounts"
                values={paidValues}
                choices={() => methodChoices}
                picked={paidAs}
                onPick={(v, to) => setPaidAs((m) => ({ ...m, [v]: to }))}
                statusOf={(v) => (!paidAs[v] ? "need" : paidAs[v] === BLANK ? "ign" : "auto")}
              />
              <p className="help">
                {unmatched.length > 0 ? `${unmatched.map(([v]) => `“${v}”`).join(", ")} could be more than one of yours, or none, so ${unmatched.length === 1 ? "it needs" : "they need"} you. ` : ""}
                Whether these come off a balance or a card bill is yours to say at the last step.
              </p>
            </div>
          ) : (
            <div />
          )}
          {catValues.length > 0 && (
            <div className="well">
              <MatchTable
                title="Categories, matched to yours"
                values={catValues}
                choices={catChoices}
                picked={catAs}
                onPick={(v, to) => setCatAs((m) => ({ ...m, [v]: to }))}
                statusOf={(v) => (isOwn(catAs[v]) ? "auto" : "new")}
              />
              <p className="help">New ones are added as they are. Tidy can join them with yours later.</p>
            </div>
          )}
        </div>
      )}
    </>
  );
}

function CheckStep({
  fields,
  checked,
  bad,
  holdings,
  will,
  section,
  exp,
  kind,
  replace,
  setReplace,
  saveTemplate,
  setSaveTemplate,
  tidied,
  templateName,
  setTemplateName,
  folded,
  spends,
  addSpends,
  setAddSpends,
  from,
  onFlip,
  settled,
  setSettled,
}: {
  fields: Field[];
  checked: Checked[];
  bad: Checked[];
  holdings: boolean;
  will: Preview[];
  section: Section | null;
  exp: Expenses | null;
  kind?: Kind;
  replace: boolean;
  setReplace: (on: boolean) => void;
  saveTemplate: boolean;
  setSaveTemplate: (on: boolean) => void;
  tidied: boolean;
  templateName: string;
  setTemplateName: (name: string) => void;
  folded: boolean;
  spends: number;
  addSpends: boolean;
  setAddSpends: (on: boolean) => void;
  from: string;
  onFlip: () => void;
  settled: boolean;
  setSettled: (on: boolean) => void;
}) {
  const good = checked.filter((c) => c.problems.length === 0);
  const refunds = exp
    ? negatives(
        good.map((c) => c.row),
        "amount",
      )
    : 0;
  return (
    <>
      <Stats
        look="box"
        className="tiles"
        items={[
          { label: "rows ready", value: checked.length - bad.length },
          { label: "rows left out", value: bad.length },
          ...(holdings ? [{ label: `${section?.kind === "funds" ? "schemes" : section?.kind === "crypto" ? "coins" : "scrips"} you will hold`, value: will.length }] : []),
          ...(exp ? [{ label: "in all", value: money(good.reduce((t, c) => t + (Number(String(c.row.amount).replace(/[,₹\s]/g, "")) || 0), 0)) }] : []),
        ]}
      />
      {refunds * 2 > good.length && (
        <div className="well gap">
          <p className="help warnline">
            <span className="ms" aria-hidden="true">
              warning
            </span>
            {refunds.toLocaleString("en-IN")} of {good.length.toLocaleString("en-IN")} amounts are negative, and I read a negative amount as a refund. If this file writes money spent as negative, flip
            them before you save.
          </p>
          <div>
            <Button variant="outlined" onClick={onFlip} icon={<Icon>swap_vert</Icon>}>
              Flip every amount
            </Button>
          </div>
        </div>
      )}
      {bad.length > 0 && (
        <div className="well gap">
          <RowsTable fields={fields} rows={bad.slice(0, 8).map((c) => c.row)} problems={bad.slice(0, 8).map((c) => c.problems.join("; "))} />
          {bad.length > 8 && <p className="help">And {bad.length - 8} more like these.</p>}
        </div>
      )}
      {holdings && will.length > 0 && (
        <div className="well gap">
          <p className="label">How it will look, before today's prices</p>
          <div className="tw">
            <table className="dt">
              <thead>
                <tr>
                  <th className="l">Holding</th>
                  <th>{section?.kind === "funds" ? "Units" : "Quantity"}</th>
                  <th>Put in</th>
                </tr>
              </thead>
              <tbody>
                {will.slice(0, 30).map((h) => (
                  <tr key={h.key}>
                    <td className="l wrap">
                      <span className="nm">{h.name}</span>
                    </td>
                    <td className="num">{qty(h.quantity)}</td>
                    <td className="num">{money(h.invested)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {folded && good.length > 0 && (
        <div className="well gap">
          <p className="label">What I'll keep</p>
          <RowsTable fields={fields} rows={good.map((c) => c.row)} />
        </div>
      )}
      <div className="opts gap">
        {spends > 0 && (
          <SwitchRow
            checked={addSpends}
            onChange={setAddSpends}
            title={`Also add its ${spends} withdrawals to Expenses`}
            detail={
              addSpends
                ? `${spends} spends from ${from || "this account"}, with no category yet, for you to tag one by one.`
                : `That's ${spends} spends to tag by hand. Leave it off to start your expenses clean from today.`
            }
          />
        )}
        {section && (
          <SwitchRow
            checked={replace}
            onChange={setReplace}
            title="Replace what is there"
            detail={replace ? `Every row now in ${section.name} is removed first.` : "Rows already there are kept. A repeat is skipped, and fills in whatever the row there left blank."}
          />
        )}
        {exp && !section && (
          <SwitchRow
            checked={settled}
            onChange={setSettled}
            title="My balances already count these"
            detail={
              settled
                ? "These spends come off no account balance and no card bill. They are history."
                : "Spends after the day you set a balance come off it, and spends since a card's last statement go on its bill."
            }
          />
        )}
        <SwitchRow
          checked={saveTemplate}
          onChange={setSaveTemplate}
          title="Save as a template"
          detail={tidied ? "Reuse these columns and this tidying for the next file like this, with no AI needed." : "Reuse these columns for the next file like this."}
        />
        {saveTemplate && (
          <TextField
            className="compact"
            aria-label="Template name"
            value={templateName}
            onChange={setTemplateName}
            placeholder={kind?.template ? `Name, like ${kind.template.replace(/^e\.g\.\s*/, "")}` : exp ? "Name, like Walnut export" : "Name, like My broker export"}
            maxLength={80}
            autoFocus
          />
        )}
      </div>
    </>
  );
}

// A saved template fits a file when every column it matched is in the file; the one matching most columns wins.
function lookalike(templates: Template[], headers: string[]): Template | null {
  let best: Template | null = null;
  let most = 1;
  for (const t of templates) {
    const used = Object.values(t.payload.mapping).filter(Boolean);
    if (used.length > most && used.every((h) => headers.includes(h))) {
      best = t;
      most = used.length;
    }
  }
  return best;
}

export default function ImportDialog({ target, onClose, onDone }: Props) {
  const p = usePortfolio();
  const say = useSnack();
  const { catalogue } = useSession();
  const exp = target.kind === "expenses" ? target.expenses : null;
  const section = target.kind === "section" ? target.section : null;
  const fields = useMemo(() => section?.fields ?? (target.kind === "cards" ? catalogue?.cardFields : catalogue?.expenseFields) ?? [], [section, catalogue, target.kind]);
  const tkind = section?.kind ?? target.kind;
  const name = section?.name ?? (target.kind === "cards" ? "Credit Cards" : "Expenses");
  const holdings = section?.kind === "stocks" || section?.kind === "funds" || section?.kind === "bonds" || section?.kind === "crypto";
  const hist = section ? HISTORIES[section.kind] : undefined;
  const templates = useLoad<Template[]>(`/portfolios/${p.id}/templates`);
  const mine = (templates.data ?? []).filter((t) => t.kind === tkind);
  const kind = catalogue?.kinds.find((k) => k.key === section?.kind);
  const cell = (v: string) => (/[",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const examples = fields.map((f) => f.example ?? kind?.fields.find((k) => k.key === f.key)?.example ?? "");
  const sample = [fields.map((f) => cell(f.label)), ...(examples.some(Boolean) ? [examples.map(cell)] : [])].map((r) => r.join(",")).join("\n");

  const [step, setStep] = useState(0);
  const [text, setText] = useState("");
  const [pasting, setPasting] = useState(false);
  const [file, setFile] = useState<{ name: string; text: string; rows: number } | null>(null);
  const [table, setTable] = useState<Table | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [paidAs, setPaidAs] = useState<Record<string, string>>({});
  const [catAs, setCatAs] = useState<Record<string, string>>({});
  const [chosen, setChosen] = useState<Template | null>(null);
  const [similar, setSimilar] = useState<Template | null>(null);
  const [tidy, setTidy] = useState<Tidied | null>(null);
  const [output, setOutput] = useState<Record<string, string>[] | null>(null);
  const [pending, setPending] = useState(0);
  const [replace, setReplace] = useState(false);
  const [saveTemplate, setSaveTemplate] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const [snapshot, setSnapshot] = useState(false);
  const [history, setHistory] = useState(false);
  const [who, setWho] = useState("");
  const [addSpends, setAddSpends] = useState(false);
  const [settled, setSettled] = useState(true);
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const active = useMemo(() => (history && hist ? hist.fields(fields) : fields), [history, hist, fields]);
  const mapped = useMemo(() => (table ? applyMapping(table, mapping) : []), [table, mapping]);
  // A list of what is held has no trades in it, so each row stands as a purchase on the day it was true.
  const buy = fields.find((f) => f.key === "action")?.choices?.[0] ?? "Buy";
  const today = new Date().toLocaleDateString("en-CA");
  const paidValues = useMemo(() => (exp && mapping.paid_with ? counted(mapped, "paid_with") : []), [exp, mapped, mapping.paid_with]);
  const catValues = useMemo(() => (exp && mapping.category ? counted(mapped, "category").filter(([v]) => v) : []), [exp, mapped, mapping.category]);
  const matched = useMemo(
    () =>
      exp
        ? mapped.map((r) => {
            const paid = paidAs[(r.paid_with ?? "").trim()];
            return { ...r, paid_with: paid && paid !== BLANK ? paid : "", category: catAs[(r.category ?? "").trim()] ?? (r.category ?? "").trim() };
          })
        : snapshot
          ? mapped.map((r) => ({ ...r, action: r.action || buy, date: r.date || today }))
          : history && hist?.fill
            ? mapped.map((r) => ({ ...r, ...Object.fromEntries(Object.entries(hist.fill!).map(([k, [v]]) => [k, r[k] || v])) }))
            : mapped,
    [exp, mapped, paidAs, catAs, snapshot, buy, today, history, hist],
  );
  const raw = useMemo(() => (table ? table.rows.map((r) => Object.fromEntries(table.headers.map((h, i) => [h, r[i]]))) : []), [table]);
  const tidied = output ?? [];
  const funds = section?.kind === "funds";
  const unpriced = useMemo(() => (funds ? [...new Set(tidied.filter((r) => !r.isin && r.scheme).map((r) => r.scheme))] : []), [funds, tidied]);
  const final = useMemo(() => (unpriced.length ? tidied.map((r) => (!r.isin && picks[r.scheme] ? { ...r, isin: picks[r.scheme] } : r)) : tidied), [unpriced, tidied, picks]);
  // A history is folded into the rows the section keeps, so it is those rows that are checked and saved.
  const folded = useMemo(() => (history && hist ? hist.fold(final, who.trim()) : final), [history, hist, final, who]);
  const spends = useMemo(() => (history && hist?.debits ? hist.debits(final) : []), [history, hist, final]);
  const checked = useMemo(() => check(folded, fields), [folded, fields]);
  const bad = checked.filter((c) => c.problems.length > 0);
  const will = useMemo(() => (holdings && section ? preview(section.kind, final) : []), [holdings, section, final]);

  const column = (t: Table, h: string) => t.rows.map((row) => row[t.headers.indexOf(h)] ?? "");
  const guess = (t: Table, of: Field[], kept: Record<string, string> = {}) => {
    const used = Object.values(kept);
    return {
      ...guessMapping(
        t.headers.filter((h) => !used.includes(h)),
        of.filter((f) => !kept[f.key]),
        (h) => column(t, h),
      ),
      ...kept,
    };
  };
  const flipHistory = () => {
    const on = !history;
    setHistory(on);
    if (table && hist) setMapping(guess(table, on ? hist.fields(fields) : fields));
  };

  const fromTemplate = (t: Template, headers: string[]) => Object.fromEntries(Object.entries(t.payload.mapping).filter(([, h]) => headers.includes(h)));

  const read = (body: string): Table | null => {
    if (/^\s*[[{]/.test(body)) {
      setError("That's a JSON file. Export it as CSV, or open it in a spreadsheet and save it as CSV.");
      return null;
    }
    const t = parseCSV(body);
    if (t.headers.length < 2 || t.rows.length === 0) {
      setError("That doesn't look like a CSV table. It needs a header row and at least one row below it.");
      return null;
    }
    return t;
  };

  const take = async (f: File) => {
    setError(null);
    if (!/\.csv$/i.test(f.name) && f.type !== "text/csv") {
      setFile(null);
      setError(`${f.name} isn't a CSV file. Export it as CSV, or open it in a spreadsheet and save it as CSV.`);
      return;
    }
    const body = await f.text();
    const t = read(body);
    setFile(t ? { name: f.name, text: body, rows: t.rows.length } : null);
  };

  const given = target.kind === "expenses" ? target.file : undefined;
  useEffect(() => {
    if (given) void take(given);
  }, [given]);

  const next = () => {
    const t = read(file?.text ?? text);
    if (!t) return;
    setError(null);
    setTable(t);
    setSimilar(chosen ? null : lookalike(mine, t.headers));
    const kept = chosen ? fromTemplate(chosen, t.headers) : {};
    let asHistory = chosen ? history : false;
    if (hist && !chosen) {
      const g = guess(t, hist.fields(fields));
      asHistory = hist.looks(t.headers, g.action ? column(t, g.action) : []);
      setHistory(asHistory);
    }
    const m = guess(t, asHistory && hist ? hist.fields(fields) : fields, kept);
    setMapping(m);
    if (holdings && !chosen) setSnapshot(!(m.action && sides(column(t, m.action))));
    if (exp) {
      const rows = applyMapping(t, m);
      const paid: Record<string, string> = {};
      for (const [v] of counted(rows, "paid_with")) {
        const g = guessMethod(exp, v);
        if (g) paid[v] = g;
      }
      setPaidAs(paid);
      const cats: Record<string, string> = {};
      for (const [v] of counted(rows, "category")) {
        const hit = exp.categories.find((c) => low(c.name) === low(v));
        if (v) cats[v] = hit?.name ?? v;
      }
      setCatAs(cats);
    }
    setStep(1);
  };

  const applyTemplate = (id: string) => {
    const t = mine.find((x) => x.id === id) ?? null;
    setChosen(t);
    if (!t) return;
    setSnapshot(!!t.payload.snapshot);
    setHistory(!!t.payload.history);
    setTidy(t.payload.script ? { code: t.payload.script, summary: t.payload.summary ?? `Tidied the way “${t.name}” does.`, steps: t.payload.steps } : null);
    setSaveTemplate(true);
    setTemplateName(t.name);
    if (table) {
      const kept = fromTemplate(t, table.headers);
      const taken = Object.values(kept);
      setMapping((m) => ({ ...Object.fromEntries(Object.entries(m).filter(([, h]) => !taken.includes(h))), ...kept }));
    }
    setSimilar(null);
    say(`Using “${t.name}”`);
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const good = checked.filter((c) => c.problems.length === 0).map((c) => onlyFields(c.row, fields));
      const tname = saveTemplate ? templateName.trim() : "";
      const source = file ? file.name : tname ? `Pasted with ${tname}` : "Pasted CSV";
      // Before the rows: a save that fails or is cut short must not take the template's work with it.
      if (tname) {
        await put(`/portfolios/${p.id}/templates`, {
          kind: tkind,
          name: tname,
          payload: { mapping, processed: !tidy, script: tidy?.code, summary: tidy?.summary, steps: tidy?.steps, snapshot, history },
        });
      }
      if (section) {
        const imp = await post<Import>(`/sections/${section.id}/import`, { source, rows: good, replace, basis: snapshot ? "snapshot" : undefined });
        let also = "";
        if (addSpends && spends.length > 0) {
          const e = await get<Expenses>(`/portfolios/${p.id}/expenses`);
          const paid = e.methods.find((m) => m.kind === "account" && m.name === who.trim())?.key ?? "";
          const sp = await post<SpendImport>(`/portfolios/${p.id}/spends/import`, { source, rows: spends.map((r) => ({ ...r, paid_with: paid })) });
          also = ` and ${sp.added} spend${sp.added === 1 ? "" : "s"} to Expenses`;
        }
        say(
          `Added ${imp.added} row${imp.added === 1 ? "" : "s"}${imp.skipped ? `, ${imp.skipped} already there` : ""}${imp.filled ? `, ${imp.filled} of them filled in` : ""}${imp.replaced ? `, replaced ${imp.replaced} opening position${imp.replaced === 1 ? "" : "s"}` : ""}${also}`,
          false,
          target.kind === "section" && target.undo && imp.added > 0 ? { label: "Undo", run: () => target.undo?.(imp) } : undefined,
        );
      } else if (target.kind === "cards") {
        const res = await post<{ added: number; skipped: number }>(`/portfolios/${p.id}/cards/import`, { rows: good });
        target.onSaved(await get<Expenses>(`/portfolios/${p.id}/expenses`));
        say(`Added ${res.added} card${res.added === 1 ? "" : "s"}${res.skipped ? `, ${res.skipped} already there` : ""}`);
      } else if (target.kind === "expenses") {
        const key = (n: string) => target.expenses.methods.find((m) => m.name === n)?.key ?? "";
        const imp = await post<SpendImport>(`/portfolios/${p.id}/spends/import`, { source, settled, rows: good.map((r) => ({ ...r, paid_with: key(String(r.paid_with ?? "")) })) });
        target.onSaved(await get<Expenses>(`/portfolios/${p.id}/expenses`));
        say(`Added ${imp.added} spend${imp.added === 1 ? "" : "s"}${imp.skipped ? `, ${imp.skipped} already there` : ""}`);
      }
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const preset: Record<string, string> = snapshot
    ? { action: `${buy}, every row`, date: "Today, every row" }
    : history && hist?.fill
      ? Object.fromEntries(Object.entries(hist.fill).map(([k, [, said]]) => [k, said]))
      : {};
  const missing = active.filter((f) => f.required && !mapping[f.key] && !preset[f.key]);
  const unmatched = paidValues.filter(([v]) => !paidAs[v]);
  const methodChoices: Choice[] = exp ? [...exp.methods.map((m) => ({ value: m.name, label: m.name })), { value: BLANK, label: "Leave it blank" }] : [];
  const catChoices = (v: string): Choice[] => {
    const own = exp?.categories.map((c) => ({ value: c.name, label: c.name })) ?? [];
    return own.some((c) => low(c.value) === low(v)) ? own : [...own, { value: v, label: `Add “${v}”` }];
  };
  const isOwn = (v: string) => exp?.categories.some((c) => c.name === v) ?? false;

  useEffect(() => {
    if (step !== 0 || pasting || file) return;
    // Pasting anywhere on the first step is taken as rows, so the paste box need not be opened first.
    const onPaste = (e: ClipboardEvent) => {
      const rows = e.clipboardData?.getData("text") ?? "";
      if (!rows.includes("\n")) return;
      e.preventDefault();
      setPasting(true);
      setText(rows);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [step, pasting, file]);

  const note = [
    "",
    table ? `${table.rows.length} ${table.rows.length === 1 ? "row" : "rows"}, ${table.headers.length} ${table.headers.length === 1 ? "column" : "columns"}` : "",
    pending > 0 ? `${pending} to fix or leave out` : "",
    `${checked.length - bad.length} of ${checked.length} ${checked.length === 1 ? "row" : "rows"} ready`,
  ][step];
  const forward = [
    { onClick: next, disabled: !file && !text.trim() },
    { onClick: () => setStep(2), disabled: unmatched.length > 0 || (history && !!hist?.name && !who.trim()) },
    { onClick: () => setStep(3), disabled: output === null },
    {
      onClick: () => void save(),
      disabled: checked.length === bad.length || (saveTemplate && !templateName.trim()),
      label: `Save ${checked.length - bad.length} ${checked.length - bad.length === 1 ? "row" : "rows"}`,
      icon: "download_done",
    },
  ][step];
  const footer = (
    <DialogActions
      note={note}
      onBack={step > 0 ? () => setStep(step - 1) : undefined}
      busy={busy}
      label={forward.label ?? "Next"}
      icon={forward.icon}
      onClick={forward.onClick}
      disabled={forward.disabled}
    />
  );

  return (
    <Dialog title={`Import into ${name}`} icon={section?.icon ?? (target.kind === "cards" ? "credit_card" : "receipt_long")} onClose={onClose} steps={STEPS} step={step} footer={footer}>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {step === 0 && (
        <BringStep
          kind={target.kind}
          exp={exp}
          mine={mine}
          chosen={chosen}
          onTemplate={applyTemplate}
          file={file}
          onFile={(f) => void take(f)}
          onDropFile={() => setFile(null)}
          pasting={pasting}
          setPasting={setPasting}
          text={text}
          setText={setText}
          sample={sample}
        />
      )}
      {step === 1 && table && similar && (
        <div className="offer">
          <span className="ms" aria-hidden="true">
            bookmark
          </span>
          <p>
            <b>Looks similar to “{similar.name}”. Want me to use the template?</b>
            {similar.payload.script ? "It matches the columns and tidies the rows the way it did last time." : "It matches the columns the way it did last time."}
          </p>
          <div className="oa">
            <Button variant="tonal" onClick={() => applyTemplate(similar.id)}>
              Use it
            </Button>
            <Button variant="text" onClick={() => setSimilar(null)}>
              No thanks
            </Button>
          </div>
        </div>
      )}
      {step === 1 && table && holdings && (
        <div className="well found">
          <span className="ms" aria-hidden="true">
            {snapshot ? "inventory_2" : "swap_vert"}
          </span>
          <p>
            {snapshot
              ? mapping.action
                ? "Each row counts as a holding at what it cost."
                : "No buys or sells in this file, so each row counts as a holding at what it cost."
              : mapping.action
                ? `Each row is a buy or a sell, read from ${mapping.action}.`
                : "Each row is a trade; pick the column that says buy or sell for Action below."}{" "}
            <button type="button" className="linkbtn" onClick={() => setSnapshot(!snapshot)}>
              {snapshot ? "Treat as trades instead" : "Treat as what I hold instead"}
            </button>
          </p>
        </div>
      )}
      {step === 1 && table && hist && (
        <div className="well found">
          <span className="ms" aria-hidden="true">
            {history ? "receipt_long" : "inventory_2"}
          </span>
          <div>
            <p>
              {history ? hist.said : hist.held}{" "}
              <button type="button" className="linkbtn" onClick={flipHistory}>
                {history ? "Treat as a list instead" : hist.flip}
              </button>
            </p>
            {history && hist.name && (
              <TextField className="compact" label={`Which ${hist.name.label.toLowerCase()} is this?`} value={who} onChange={setWho} placeholder={hist.name.example} maxLength={80} />
            )}
          </div>
        </div>
      )}
      {step === 1 && table && (
        <MatchStep
          fields={active}
          table={table}
          mapping={mapping}
          setMapping={setMapping}
          matched={matched}
          missing={missing}
          preset={preset}
          exp={exp}
          paidValues={paidValues}
          catValues={catValues}
          paidAs={paidAs}
          setPaidAs={setPaidAs}
          catAs={catAs}
          setCatAs={setCatAs}
          unmatched={unmatched}
          methodChoices={methodChoices}
          catChoices={catChoices}
          isOwn={isOwn}
        />
      )}
      {step === 2 && table && (
        <TidyStep
          pid={section?.portfolioId ?? p.id}
          fields={active}
          columns={table.headers}
          unused={table.headers.filter((h) => !Object.values(mapping).includes(h))}
          mapping={mapping}
          holdings={snapshot}
          mapped={matched}
          raw={raw}
          tidy={tidy}
          setTidy={setTidy}
          onOutput={setOutput}
          onPending={setPending}
        />
      )}
      {step === 3 && unpriced.length > 0 && <FundMatch names={unpriced} picks={picks} setPicks={setPicks} />}
      {step === 3 && (
        <CheckStep
          fields={fields}
          checked={checked}
          bad={bad}
          holdings={!!holdings}
          will={will}
          section={section}
          exp={exp}
          kind={kind}
          replace={replace}
          setReplace={setReplace}
          saveTemplate={saveTemplate}
          setSaveTemplate={setSaveTemplate}
          tidied={!!tidy}
          templateName={templateName}
          setTemplateName={setTemplateName}
          folded={history}
          spends={spends.length}
          addSpends={addSpends}
          setAddSpends={setAddSpends}
          from={who.trim()}
          settled={settled}
          setSettled={setSettled}
          onFlip={() => setOutput((o) => o && o.map((r) => ({ ...r, amount: flipSign(r.amount ?? "") })))}
        />
      )}
    </Dialog>
  );
}
