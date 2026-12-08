import { useMemo, useRef, useState } from "react";

import { get, post, type HeldOn, type Import, type Row, type Section } from "../lib/api";
import type { HoldingKind } from "../lib/depository";
import { date, qty } from "../lib/format";
import { onlyFields } from "../lib/rows";
import type { Page } from "../lib/cas";
import { mask } from "../lib/mask";
import { runScript } from "../lib/sandbox";
import { asOf, fromReader, readStatement, reviewCams, reviewDemat, selfCheck, type Item, type Parsed } from "../lib/statement";
import type { Tidied } from "./TidyStep";
import { Badge, IconBadge } from "../design-system/Badge";
import Dialog from "../design-system/Dialog";
import { DialogActions } from "../design-system/DialogActions";
import { DropZone } from "../design-system/DropZone";
import { Recipe, Step } from "../design-system/Recipe";
import { TextField } from "../design-system/Fields";
import Spinner from "../design-system/Spinner";
import { useSnack } from "../design-system/Snack";

interface Props {
  portfolioId: string;
  onClose: () => void;
  onDone: () => void;
}

const KINDS: { kind: HoldingKind; name: string }[] = [
  { kind: "stocks", name: "Stocks" },
  { kind: "funds", name: "Mutual Funds" },
  { kind: "bonds", name: "Bonds" },
];

const TONE: Record<Item["status"], "ok" | "new" | "bad"> = { match: "ok", adds: "new", missing: "new", differs: "bad", absent: "bad" };

// The model sees no more of a statement than this, and only masked.
const SHOWN_PAGES = 2;
const SHOWN_LINES = 300;
const PEEK = 5;
const EXAMPLE = "My fund house's account statement";

const linesOf = (pages: Page[]) => pages.flatMap((p, i) => p.map((l) => ({ page: String(i + 1), text: l.text })));

type Reply = { ai: false } | ({ ai: true } & Tidied);

interface Review {
  parsed: Parsed;
  items: Item[];
  sections: Section[];
  warnings: string[];
  reader?: Tidied;
}

export default function StatementDialog({ portfolioId, onClose, onDone }: Props) {
  const say = useSnack();
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [needsPassword, setNeedsPassword] = useState(false);
  const [reading, setReading] = useState(false);
  const [review, setReview] = useState<Review | null>(null);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The pages of a statement no built-in reader follows.
  const [unknown, setUnknown] = useState<Page[] | null>(null);
  const [about, setAbout] = useState("");
  const [change, setChange] = useState("");
  const [all, setAll] = useState(false);
  const [checking, setChecking] = useState(false);
  const reads = useRef(0);

  // Masked once, so what is shown here is exactly what is sent, scrambled digits and all.
  const sent = useMemo(() => {
    if (!unknown) return [];
    return linesOf(unknown)
      .filter((l) => Number(l.page) <= SHOWN_PAGES)
      .slice(0, SHOWN_LINES)
      .map((l) => `${l.page}: ${mask(l.text)}`);
  }, [unknown]);

  const open = async (f: File, pw?: string) => {
    const n = ++reads.current;
    setReading(true);
    setError(null);
    try {
      const { readPages } = await import("../lib/pdf");
      const pages = await readPages(await f.arrayBuffer(), pw);
      setNeedsPassword(false);
      setPassword("");
      let parsed: Parsed;
      try {
        parsed = readStatement(pages);
      } catch {
        if (n !== reads.current) return;
        setAll(false);
        setUnknown(pages);
        return;
      }
      await build(parsed, n);
    } catch (e) {
      if (n !== reads.current) return;
      const err = e as { name?: string; wrong?: boolean; message: string };
      if (err.name === "PasswordNeeded") {
        setNeedsPassword(true);
        if (err.wrong) setError(err.message);
      } else {
        setError(err.message);
      }
    } finally {
      if (n === reads.current) setReading(false);
    }
  };

  const build = async (parsed: Parsed, n: number, reader?: Tidied) => {
    const [sections, held] = await Promise.all([get<Section[]>(`/portfolios/${portfolioId}/sections`), get<HeldOn[]>(`/portfolios/${portfolioId}/positions?on=${asOf(parsed)}`)]);
    let items: Item[];
    const warnings = [...parsed.st.warnings];
    if (parsed.type === "cams") {
      const funds = sections.find((s) => s.kind === "funds");
      const rows = funds ? await get<Row[]>(`/sections/${funds.id}/rows`) : [];
      items = reviewCams(parsed.st, held, rows);
    } else {
      const r = reviewDemat(parsed.st, held);
      items = r.items;
      if (r.unchecked > 0) warnings.push(`${r.unchecked} of your holdings have no ISIN in my books, so I couldn't check them against the statement.`);
    }
    if (n !== reads.current) return;
    setReview({ parsed, items, sections, warnings, reader });
    setPicked(Object.fromEntries(items.map((i) => [i.id, i.on])));
  };

  // The model writes a reader from the masked lines above; it runs here, in the sandbox, over the real file.
  const learn = async (previous?: Tidied) => {
    if (!unknown) return;
    const n = ++reads.current;
    setReading(true);
    setError(null);
    try {
      let ask = { previous: previous?.code, change: previous ? change.trim() : undefined };
      // A reader whose totals don't agree with the statement's gets one go at fixing itself before the person sees it.
      for (let tries = 0; ; tries++) {
        const r = await post<Reply>(`/portfolios/${portfolioId}/statement-reader`, { about: about.trim(), lines: sent, ...ask });
        if (!r.ai) throw new Error("I need an AI model to read a statement I don't know; set one up under Admin.");
        const reader = { summary: r.summary, steps: r.steps ?? [], code: r.code };
        let parsed: Parsed | null = null;
        let wrong: string | null;
        try {
          const out = await runScript(reader.code, linesOf(unknown), []);
          parsed = fromReader(out.rows, about.trim());
          wrong = selfCheck(parsed);
        } catch (e) {
          // The error came from running on the real file, so it is masked like the lines were.
          wrong = `The reader failed: ${mask((e as Error).message)}. Fix it.`;
          if (tries === 1) throw new Error(`The reader stopped: ${(e as Error).message}. Say more about the statement and try again.`);
        }
        if (n !== reads.current) return;
        if (parsed && (!wrong || tries === 1)) {
          await build(parsed, n, reader);
          break;
        }
        setChecking(true);
        ask = { previous: reader.code, change: wrong ?? "" };
      }
      setChange("");
    } catch (e) {
      if (n === reads.current) setError((e as Error).message);
    } finally {
      if (n === reads.current) {
        setReading(false);
        setChecking(false);
      }
    }
  };

  const pick = (f: File) => {
    setFile(f);
    setUnknown(null);
    setNeedsPassword(false);
    void open(f);
  };

  // Back from a reader's review returns to the description, so it can be said better; otherwise to choosing a file.
  const back = () => {
    reads.current++;
    setError(null);
    setReading(false);
    if (review?.reader) return setReview(null);
    setReview(null);
    setFile(null);
    setUnknown(null);
  };

  const chosen = (review?.items ?? []).filter((i) => picked[i.id] && i.rows.length > 0);
  const plan = KINDS.map(({ kind, name }) => {
    const section = review?.sections.find((s) => s.kind === kind) ?? null;
    const items = chosen.filter((i) => i.kind === kind);
    return { kind, name: section?.name ?? name, section, items, rows: items.flatMap((i) => i.rows) };
  }).filter((p) => p.rows.length > 0);
  const total = plan.reduce((a, p) => a + p.rows.length, 0);
  const creating = plan.filter((p) => !p.section).map((p) => p.name);

  const save = async () => {
    if (!review || !file) return;
    setBusy(true);
    setError(null);
    try {
      let added = 0;
      let skipped = 0;
      let replaced = 0;
      const sections = [...review.sections];
      for (const p of plan) {
        let section = sections.find((s) => s.kind === p.kind);
        if (!section) {
          section = await post<Section>(`/portfolios/${portfolioId}/sections`, { kind: p.kind });
          sections.push(section);
          setReview({ ...review, sections: [...sections] });
        }
        const fields = section.fields;
        // One import per basis, as the server marks a whole batch the same way.
        for (const basis of ["", "opening", "snapshot"] as const) {
          const rows = p.items.filter((i) => (i.basis ?? "") === basis).flatMap((i) => i.rows);
          if (rows.length === 0) continue;
          const imp = await post<Import>(`/sections/${section.id}/import`, { source: file.name, rows: rows.map((r) => onlyFields(r, fields)), replace: false, basis });
          added += imp.added;
          skipped += imp.skipped;
          replaced += imp.replaced ?? 0;
        }
      }
      say(`Added ${added} row${added === 1 ? "" : "s"}${skipped ? `, ${skipped} already there` : ""}${replaced ? `, replaced ${replaced} opening position${replaced === 1 ? "" : "s"}` : ""}`);
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const kindLabel = review?.parsed.about ?? (review?.parsed.type === "cams" ? "CAMS or KFintech statement" : `${review?.parsed.st.depository} statement`);
  const fresh =
    creating.length === 0 ? "" : creating.length === 1 ? `, including a new ${creating[0]} section` : `, including new sections for ${creating.slice(0, -1).join(", ")} and ${creating.at(-1)}`;
  const summary = total === 0 ? "Nothing to add" : `Adds ${total} row${total === 1 ? "" : "s"} across ${plan.length} section${plan.length === 1 ? "" : "s"}${fresh}`;

  const footer = review ? (
    <DialogActions note={summary} onBack={back} busy={busy} icon="download_done" label="Save" onClick={() => void save()} disabled={total === 0} />
  ) : unknown ? (
    <DialogActions note="" onBack={back} busy={reading} icon="send" label="Send to the model" onClick={() => void learn()} disabled={!about.trim()} />
  ) : (
    <DialogActions note="" />
  );

  return (
    <Dialog title="Upload a statement" icon="upload_file" onClose={onClose} steps={["Choose the file", "Review"]} step={review ? 1 : 0} footer={footer}>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {!review && (
        <>
          {!unknown && (
            <>
              <p className="label">How This Works</p>
              <Recipe compact>
                <Step n={1} title="Choose Your Statement" note="CAMS, KFintech, NSDL, CDSL or any other" />
                <Step n={2} title="Unlock It Here" note="The file and password never leave this tab" />
                <Step n={3} title="I Read It" note="For an unfamiliar one, you see what your model gets first" />
                <Step n={4} title="You Check It" note="Nothing is saved until you tick it" />
              </Recipe>
            </>
          )}
          <DropZone
            icon="picture_as_pdf"
            title={file ? file.name : "Drop the PDF here or choose it"}
            hint={unknown ? "Not this one? Drop another." : "A PDF, locked or not"}
            accept="application/pdf"
            busy={reading}
            onFile={pick}
          />
          {needsPassword && file && (
            <form
              className="pwrow"
              onSubmit={(e) => {
                e.preventDefault();
                void open(file, password);
              }}
            >
              <TextField label="Statement password" type="password" value={password} onChange={setPassword} autoFocus autocomplete="off" />
              <md-filled-tonal-button type="submit" disabled={!password || reading}>
                <md-icon slot="icon">lock_open</md-icon>
                Open
              </md-filled-tonal-button>
            </form>
          )}
          {unknown && (
            <>
              <div className="tidy-said">
                {reading ? <Spinner size={28} label="Writing a reader" /> : <IconBadge icon="auto_awesome" size={28} round tone="note" />}
                <p>
                  {reading
                    ? checking
                      ? "Its totals didn't match the statement's, so it's fixing its reader…"
                      : "Your AI model is writing a reader…"
                    : "Not a CAMS, KFintech, NSDL or CDSL statement, but I can still bring it in:"}
                </p>
              </div>
              <Recipe compact>
                <Step n={1} title="Tell Me What It Is">
                  <TextField
                    aria-label="What is this statement?"
                    value={about}
                    onChange={setAbout}
                    placeholder={`e.g. ${EXAMPLE} (Tab to use)`}
                    maxLength={300}
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === "Tab" && !e.shiftKey && !about.trim()) {
                        e.preventDefault();
                        setAbout(EXAMPLE);
                      }
                      if (e.key === "Enter" && about.trim() && !reading) void learn();
                    }}
                  />
                </Step>
                <Step n={2} title="Check What Your Model Gets" note="Names, places, funds and numbers disguised">
                  <div className={`peek masked${all ? " all" : ""}`}>
                    <pre className="tpl-code">{sent.join("\n")}</pre>
                  </div>
                  {sent.length > PEEK && <md-text-button onClick={() => setAll(!all)}>{all ? "Show less" : `Show all ${sent.length} lines`}</md-text-button>}
                </Step>
                <Step n={3} title="Your Model Writes A Reader" note="It runs here, on the real file" />
                <Step n={4} title="You Check It" note="Nothing is saved until you tick it" />
              </Recipe>
            </>
          )}
        </>
      )}

      {review && (
        <>
          <p className="help">
            {kindLabel}, holdings on {date(asOf(review.parsed))}. My numbers are for the same day.
          </p>
          {review.reader && (
            <>
              <p className="sentence">{review.reader.summary}</p>
              {review.reader.steps && review.reader.steps.length > 0 && (
                <ul className="tidy-steps">
                  {review.reader.steps.map((st) => (
                    <li key={st}>{st}</li>
                  ))}
                </ul>
              )}
              <form
                className="tidy-change"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (change.trim() && !reading) void learn(review.reader);
                }}
              >
                <TextField
                  className="compact"
                  aria-label="What to change"
                  value={change}
                  onChange={setChange}
                  placeholder="Change something, like “the units are in the fourth column”"
                  maxLength={500}
                />
                <md-filled-tonal-button type="submit" disabled={!change.trim() || reading}>
                  {reading ? "Working…" : "Change"}
                </md-filled-tonal-button>
              </form>
            </>
          )}
          {review.warnings.length > 0 && (
            <ul className="warns">
              {review.warnings.map((w) => (
                <li key={w}>
                  <span className="ms" aria-hidden="true">
                    info
                  </span>
                  {w}
                </li>
              ))}
            </ul>
          )}
          {KINDS.map(({ kind, name }) => {
            const items = review.items.filter((i) => i.kind === kind);
            if (items.length === 0) return null;
            const section = review.sections.find((s) => s.kind === kind);
            const notes = new Set(items.map((i) => i.note));
            const shared = notes.size === 1 && items.length > 1 ? items[0].note : undefined;
            return (
              <div key={kind}>
                <p className="label gap">
                  {section?.name ?? name}
                  {!section && " · new section"}
                </p>
                {shared && <p className="help">{shared}</p>}
                <div className="tw">
                  <table className="dt">
                    <thead>
                      <tr>
                        <th className="l" />
                        <th className="l">Holding</th>
                        <th>Statement</th>
                        <th>Ebenezer</th>
                        <th className="l">Status</th>
                        <th className="l">Adds</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((i) => (
                        <tr key={i.id}>
                          <td className="l">
                            <md-checkbox
                              checked={!!picked[i.id] && i.rows.length > 0}
                              disabled={i.rows.length === 0}
                              onChange={(e) => {
                                const on = e.currentTarget.checked;
                                setPicked((p) => ({ ...p, [i.id]: on }));
                              }}
                              aria-label={`Add rows for ${i.name}`}
                            />
                          </td>
                          <td className="l wrap">
                            <span className="nm">{i.name}</span>
                            <span className="sm">{i.isin ?? "no ISIN, so it won't be priced"}</span>
                            {i.note && !shared && <span className="sm">{i.note}</span>}
                          </td>
                          <td className="num">{i.statement === null ? "—" : qty(i.statement)}</td>
                          <td className="num">{qty(i.ebenezer)}</td>
                          <td className="l">
                            <Badge tone={TONE[i.status]}>{i.label}</Badge>
                          </td>
                          <td className="l">{i.adds}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </>
      )}
    </Dialog>
  );
}
