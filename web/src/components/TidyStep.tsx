import { Button, Icon, IconButton } from "@dimwitlabs/youdimwit";
import { useEffect, useMemo, useRef, useState } from "react";

import { post, type Field } from "../lib/api";
import { madeUpRows, pickSample } from "../lib/mask";
import { check } from "../lib/rows";
import { runScript } from "../lib/sandbox";
import { remapped } from "../lib/tidy";
import { TextField } from "../design-system/Fields";
import Tip from "../design-system/Tip";
import { align, FieldValue, shownFields } from "../design-system/FieldCell";
import { IconBadge } from "../design-system/Badge";
import Spinner from "../design-system/Spinner";

// Drawing every row of a long import at once hangs the browser, so the table shows a page and offers the rest.
const PAGE = 100;

export interface Tidied {
  summary: string;
  steps?: string[];
  code: string;
  // How many made-up rows the model was shown to write this; unset for a script that came from a template, when it saw none.
  sent?: number;
  // The matching the script was written for, so a change on the step before is noticed on the way back.
  made?: { mapping: Record<string, string>; holdings: boolean };
}

interface Props {
  pid: string;
  fields: Field[];
  columns: string[];
  unused: string[];
  mapping: Record<string, string>;
  holdings?: boolean;
  mapped: Record<string, string>[];
  raw: Record<string, string>[];
  tidy: Tidied | null;
  setTidy: (t: Tidied | null) => void;
  onOutput: (rows: Record<string, string>[] | null) => void;
  onPending: (n: number) => void;
}

type Reply = { ai: false } | ({ ai: true } & Tidied);
type Row = Record<string, string>;

// Each row carries where it came from through the script, so a changed value can show what it was.
const SOURCE = "_i";
const NONE: Row[] = [];

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const missing = (f: Field) => (f.choices ? `${f.choices.join(" or ")}?` : `${f.label}?`);

function Cell({ field, row, fields, was, problem, onFix }: { field: Field; row: Row; fields: Field[]; was?: string; problem?: string; onFix: (v: string) => void }) {
  const value = row[field.key] ?? "";
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const cls = align(field);
  if (!problem)
    return (
      <td className={`${cls}${was !== undefined ? " changed" : ""}`}>
        {was !== undefined ? (
          <Tip text={was ? `Was “${was}”` : "Was empty"}>
            <FieldValue field={field} row={row} fields={fields} />
          </Tip>
        ) : (
          <FieldValue field={field} row={row} fields={fields} />
        )}
      </td>
    );
  if (field.choices)
    return (
      <td className={`${cls} fixcell`}>
        <Tip text={problem} focusable={false}>
          <button type="button" className={`fix${value ? "" : " blank"}`} onClick={() => setEditing(!editing)}>
            {value || missing(field)}
          </button>
        </Tip>
        {editing && (
          <span className="fixpick" onMouseLeave={() => setEditing(false)}>
            {field.choices.map((c) => (
              <button type="button" key={c} onClick={() => (onFix(c), setEditing(false))}>
                {c}
              </button>
            ))}
          </span>
        )}
      </td>
    );
  if (editing)
    return (
      <td className={`${cls} fixcell`}>
        <input
          className="fixin"
          size={Math.max(draft.length, 6)}
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          aria-label={field.label}
          value={draft}
          placeholder={field.type === "date" ? "2024-06-18" : field.label}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => (onFix(draft.trim()), setEditing(false))}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") (setDraft(value), setEditing(false));
          }}
        />
      </td>
    );
  return (
    <td className={`${cls} fixcell`}>
      <Tip text={problem} focusable={false}>
        <button type="button" className={`fix${value ? "" : " blank"}`} onClick={() => (setDraft(value), setEditing(true))}>
          {value || missing(field)}
        </button>
      </Tip>
    </td>
  );
}

export default function TidyStep({ pid, fields, columns, unused, mapping, holdings, mapped, raw, tidy, setTidy, onOutput, onPending }: Props) {
  const [out, setOut] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [change, setChange] = useState("");
  const [answers, setAnswers] = useState<Record<number, Row>>({});
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  const [whole, setWhole] = useState(false);
  const [again, setAgain] = useState(false);
  const asked = useRef(false);
  const made = { mapping, holdings: !!holdings };

  const asIs = useMemo(() => check(mapped, fields), [mapped, fields]);
  const badAsIs = asIs.filter((c) => c.problems.length > 0);
  const base = useMemo(() => (tidy ? (out ?? NONE) : mapped), [tidy, out, mapped]);
  const fixed = useMemo(() => base.map((r, i) => (answers[i] ? { ...r, ...answers[i] } : r)), [base, answers]);
  const checked = useMemo(() => check(fixed, fields), [fixed, fields]);
  // Rows that failed before any answer stay open to edit, so one does not jump away mid-fix.
  const failed = useMemo(() => new Set(check(base, fields).flatMap((c, i) => (c.problems.length > 0 ? [i] : []))), [base, fields]);
  const open = [...failed].filter((i) => !skipped.has(i) && checked[i].problems.length > 0);
  const waiting = busy || (!!tidy && !out);
  const [upTo, setUpTo] = useState(PAGE);
  const shown = shownFields(fields.filter((f) => f.required || base.some((r) => r[f.key])));

  useEffect(() => {
    setAnswers({});
    setSkipped(new Set());
  }, [base]);

  useEffect(() => {
    onPending(waiting ? 0 : open.length);
    onOutput(waiting || open.length > 0 ? null : fixed.filter((_, i) => !skipped.has(i)).map(({ [SOURCE]: _, ...r }) => r));
  }, [waiting, open.length, fixed, skipped, onOutput, onPending]);

  useEffect(() => {
    if (!tidy) return void setOut(null);
    let live = true;
    runScript(
      tidy.code,
      mapped.map((r, i) => ({ ...r, [SOURCE]: String(i) })),
      raw,
    )
      .then((r) => {
        if (!live) return;
        setOut(r.rows.map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v == null ? "" : String(v)]))));
        setError(null);
      })
      .catch((e: Error) => {
        if (!live) return;
        setOut(null);
        setError(`The script stopped: ${e.message}`);
      });
    return () => {
      live = false;
    };
  }, [tidy, mapped, raw]);

  const ask = async (previous?: string) => {
    setBusy(true);
    setError(null);
    try {
      // No real cell leaves the browser: the model writes its script from made-up rows with the shape of these.
      const picks = pickSample(
        raw,
        asIs.map((c) => c.problems),
      );
      const sample = madeUpRows(raw, mapped, mapping, fields, picks).map((s, n) => ({ ...s, problems: asIs[picks[n]].problems }));
      const r = await post<Reply>(`/portfolios/${pid}/tidy`, {
        fields: fields.map((f) => ({ key: f.key, label: f.label, type: f.type, required: f.required, choices: f.choices })),
        columns,
        unused,
        sample,
        previous,
        change: change.trim() || undefined,
        holdings: holdings || undefined,
      });
      if (!r.ai) {
        if (badAsIs.length > 0 || previous !== undefined) setError("I need an AI model to tidy rows; set one up under Admin. Until then, fix them below.");
        return;
      }
      setTidy({ summary: r.summary, steps: r.steps ?? [], code: r.code, sent: sample.length, made });
      setChange("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (asked.current) return;
    if (tidy) {
      // A template's script was written for no matching in particular, so this one becomes its own.
      if (!tidy.made) return void setTidy({ ...tidy, made });
      // Back on this step after matching columns differently: the script already ran on the new rows, and is written again only if it reads what moved.
      const what = tidy.made.holdings !== made.holdings ? "ask" : remapped(tidy.code, tidy.made.mapping, mapping, new Set(badAsIs.flatMap((c) => [...c.bad])));
      if (what === "same") return;
      asked.current = true;
      setAgain(true);
      if (what === "ask") void ask();
      else setTidy({ ...tidy, made });
      return;
    }
    // Columns left unmatched may hold part of a field, like charges split across brokerage and stamp duty.
    if (badAsIs.length === 0 && unused.length === 0) return;
    asked.current = true;
    void ask();
    // Only on opening the step; later runs come from the person.
  }, []);

  const fix = (i: number, key: string, v: string) => setAnswers({ ...answers, [i]: { ...answers[i], [key]: v } });
  const toggle = (i: number) => {
    const next = new Set(skipped);
    if (next.has(i)) next.delete(i);
    else next.add(i);
    setSkipped(next);
  };
  const source = (r: Row) => (r[SOURCE] !== undefined ? mapped[Number(r[SOURCE])] : undefined);
  const left = base.length - skipped.size;
  const lines = tidy ? tidy.code.split("\n") : [];
  const cut = (l: string) => (l.length > 96 ? `${l.slice(0, 96)} …` : l);
  const todo =
    open.length > 0
      ? `Fix the ${plural(open.length, "underlined row", "underlined rows")} below, or leave ${open.length === 1 ? "it" : "them"} out.`
      : `All ${plural(left, "row is", "rows are")} ready.${tidy ? " Hover an underlined value to see what it was." : ""}`;

  return (
    <>
      {busy || !tidy ? (
        <div className="tidy-said">
          {busy ? <Spinner size={28} label="Tidying" /> : <IconBadge icon="auto_awesome" size={28} round tone="note" />}
          <p>
            {busy ? (
              "Tidying your rows…"
            ) : (
              <>
                {badAsIs.length === 0 ? "Nothing needs tidying. " : ""}
                <span className="faint">{todo}</span>
              </>
            )}
          </p>
        </div>
      ) : (
        <>
          <div className="how">
            <div>
              <b>
                <span className="ms" aria-hidden="true">
                  visibility
                </span>
                What The AI Saw
              </b>
              <span className="num">{tidy.sent ? plural(tidy.sent, "made-up row", "made-up rows") : "Nothing this time"}</span>
              <span>
                {tidy.sent
                  ? `Your column names, and ${tidy.sent === 1 ? "a row shaped like yours" : `${["", "", "two", "three"][tidy.sent] ?? tidy.sent} rows shaped like yours`} with every name and number swapped. No real row left this page.`
                  : "This script came with your template, so no column name and no row was sent anywhere."}
              </span>
            </div>
            <span className="ms" aria-hidden="true">
              arrow_forward
            </span>
            <div>
              <b>
                <span className="ms" aria-hidden="true">
                  code
                </span>
                What It Wrote
              </b>
              <span className="num">{`${/^(8|11|18)/.test(String(lines.length)) ? "An" : "A"} ${lines.length}-line script`}</span>
              <span>{tidy.summary}</span>
            </div>
            <span className="ms" aria-hidden="true">
              arrow_forward
            </span>
            <div className="here">
              <b>
                <span className="ms" aria-hidden="true">
                  laptop_mac
                </span>
                What Ran Here
              </b>
              <span className="num">{out ? `${plural(base.length, "row", "rows")} tidied` : error ? "It stopped" : "Running…"}</span>
              <span>
                The script ran in your browser with no network.
                {out && ` ${left - open.length} ready, ${open.length} ${open.length === 1 ? "needs" : "need"} you${skipped.size > 0 ? `, ${skipped.size} left out` : ""}.`}
              </span>
            </div>
          </div>
          <pre className={`script${whole ? " whole" : ""}`}>{whole ? tidy.code : `${lines.slice(0, 2).map(cut).join("\n")}${lines.length > 2 ? "\n…" : ""}`}</pre>
          <div className="linerow">
            <Button variant="text" onClick={() => setWhole(!whole)} aria-expanded={whole} icon={<Icon>{whole ? "expand_less" : "expand_more"}</Icon>}>
              {whole ? "Show less of the script" : "Show the whole script"}
            </Button>
            {again && (
              <span>
                <span className="ms" aria-hidden="true">
                  refresh
                </span>
                Tidied again just now, after you changed a column on the last step
              </span>
            )}
          </div>
          {whole && tidy.steps && tidy.steps.length > 0 && (
            <ul className="tidy-steps flush">
              {tidy.steps.map((st) => (
                <li key={st}>{st}</li>
              ))}
            </ul>
          )}
          {out && <p className="help">{todo}</p>}
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}{" "}
          {!busy && !tidy && (
            <button type="button" className="linkbtn" onClick={() => void ask()}>
              Try again
            </button>
          )}
        </p>
      )}
      <form
        className="tidy-change"
        onSubmit={(e) => {
          e.preventDefault();
          if (change.trim() && !busy) void ask(tidy?.code);
        }}
      >
        <TextField className="compact" aria-label="What to change" value={change} onChange={setChange} placeholder="Like “leave out rows before 2024”" maxLength={500} />
        <Button variant="tonal" type="submit" disabled={!change.trim() || busy}>
          {busy ? "Working…" : "Change"}
        </Button>
      </form>
      {!waiting && (
        <div className="well">
          <div className="tw tidy-table">
            <table className="dt">
              <thead>
                <tr>
                  {shown.map((f) => (
                    <th className={align(f)} key={f.key}>
                      {f.label}
                    </th>
                  ))}
                  <th aria-label="Leave out" />
                </tr>
              </thead>
              <tbody>
                {fixed.map((r, i) => {
                  // A row that needs fixing always shows, however far down it is.
                  if (i >= upTo && !failed.has(i)) return null;
                  const from = source(r);
                  const out = skipped.has(i);
                  return (
                    <tr key={i} className={out ? "left-out" : undefined}>
                      {shown.map((f) => {
                        const was = from && (from[f.key] ?? "") !== (base[i][f.key] ?? "") ? (from[f.key] ?? "") : undefined;
                        const problem = !out && failed.has(i) && checked[i].bad.has(f.key) ? checked[i].problems.find((p) => p.startsWith(f.label)) : undefined;
                        return <Cell key={f.key} field={f} row={r} fields={fields} was={was} problem={problem} onFix={(v) => fix(i, f.key, v)} />;
                      })}
                      <td className="rowacts">
                        {failed.has(i) && (
                          <IconButton
                            size="xs"
                            onClick={() => toggle(i)}
                            aria-label={out ? "Keep this row" : "Leave this row out"}
                            title={out ? "Keep this row" : "Leave this row out"}
                            icon={<Icon>{out ? "add_circle_outline" : "remove_circle_outline"}</Icon>}
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {fixed.length > upTo && (
              <Button variant="text" onClick={() => setUpTo((n) => n + PAGE)}>
                Show {Math.min(PAGE, fixed.length - upTo)} more of {(fixed.length - upTo).toLocaleString("en-IN")}
              </Button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
