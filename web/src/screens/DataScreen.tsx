import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import ChangeRowsDialog from "../components/ChangeRowsDialog";
import Counts from "../components/Counts";
import ImportDialog from "../components/ImportDialog";
import { Badge } from "../design-system/Badge";
import { Band } from "../design-system/Band";
import { CardHead } from "../design-system/CardHead";
import { useConfirm } from "../design-system/Confirm";
import { PageHead } from "../design-system/PageHead";
import { Item } from "../design-system/Item";
import { align, FieldValue, shownFields } from "../design-system/FieldCell";
import { Middle } from "../design-system/Middle";
import { RowCards, type RowCard } from "../design-system/RowCards";
import { SelectionBar } from "../design-system/SelectionBar";
import { Tile } from "../design-system/Tile";
import RowDialog from "../components/RowDialog";
import SectionDialog from "../components/SectionDialog";
import StatementDialog from "../components/StatementDialog";
import { useSnack } from "../design-system/Snack";
import TemplateDialog from "../components/TemplateDialog";
import { del, post, type Holding, type Import, type Row, type Section, type SpendImport, type Template } from "../lib/api";
import { ago, andList, date, money, nameCase, plural, qty, toNumber } from "../lib/format";
import { howFilled } from "../lib/rows";
import { useLoad, usePhone } from "../lib/hooks";
import { useGrouped, usePortfolio, useSession } from "../lib/session";

type Open = { kind: "import" } | { kind: "statement" } | { kind: "row"; row: Row | null } | { kind: "section"; section: Section | null } | null;

const PAGE = 100;

interface RowsProps {
  section: Section;
  rows: Row[] | null;
  reload: () => void;
  onEdit: (r: Row) => void;
  picked: Set<string>;
  onPick: (ids: string[], on: boolean) => void;
}

function Rows({ section, rows, reload, onEdit, picked, onPick }: RowsProps) {
  const say = useSnack();
  const phone = usePhone();
  const [shown, setShown] = useState(PAGE);
  const [confirm, confirming] = useConfirm();
  if (!rows) return null;
  if (rows.length === 0) return <p className="help">No rows yet.</p>;
  const dateKey = section.fields.find((f) => f.type === "date")?.key;
  const list = [...rows].reverse();
  const cols = shownFields(section.fields);
  // The figure the section is valued by gets the weight, so each row has one number to land on.
  const lead = section.valueField || section.costField || (section.valuation === "market" || section.valuation === "nav" ? "" : section.fields.find((f) => f.type === "money" && f.required)?.key);
  if (dateKey) list.sort((a, b) => String(b.data[dateKey] ?? "").localeCompare(String(a.data[dateKey] ?? "")));
  const byKey = (k?: string) => cols.find((f) => f.key === k);
  const title = cols.find((f) => f.type === "text") ?? cols[0];
  const when = cols.find((f) => f.type === "date" && f !== title);
  const tag = cols.find((f) => f.type === "choice");
  const trade = byKey("quantity") && byKey("price");
  const figure = byKey(lead) ?? byKey("amount") ?? (trade ? undefined : cols.find((f) => f.type === "money"));
  const rest = cols.filter((f) => f !== title && f !== when && f !== tag && f !== figure && !(trade && (f.key === "quantity" || f.key === "price")));
  // A balance is what you set on its day; what it stands at after the spends paid from it since is shown under it, as every total counts it. A phone has room for the figure alone.
  const now = (r: Row) => {
    const set = toNumber(String(r.data.balance ?? ""));
    return r.spent && set !== null ? <span className="sm">{`${money(set - r.spent)} now${phone ? "" : `, after ${money(r.spent)} spent`}`}</span> : null;
  };
  const card = (r: Row): RowCard => {
    const q = toNumber(String(r.data.quantity ?? ""));
    const pr = toNumber(String(r.data.price ?? ""));
    return {
      key: r.id,
      pick: section.grouped ? undefined : { on: picked.has(r.id), label: `Select ${String(r.data[title.key] ?? "row")}`, toggle: () => onPick([r.id], !picked.has(r.id)) },
      title: <FieldValue field={title} row={r.data} fields={section.fields} />,
      meta: (
        <>
          {when && r.data[when.key] ? date(String(r.data[when.key])) : null}
          {tag && r.data[tag.key] ? <FieldValue field={tag} row={r.data} fields={section.fields} /> : null}
        </>
      ),
      figure: trade ? (
        q !== null && pr !== null ? (
          <>
            <b>{money(q * pr)}</b>
            <span className="sm">
              {qty(q)} × <FieldValue field={byKey("price")!} row={r.data} fields={section.fields} />
            </span>
          </>
        ) : null
      ) : figure ? (
        <b>
          {figure.type === "money" && r.data[figure.key] ? "₹" : ""}
          <FieldValue field={figure} row={r.data} fields={section.fields} />
          {figure.key === "balance" && now(r)}
        </b>
      ) : null,
      details: rest.map((f) => [f.label, <FieldValue key={f.key} field={f} row={r.data} fields={section.fields} />]),
      actions: section.grouped ? null : (
        <>
          <md-text-button onClick={() => onEdit(r)}>
            <md-icon slot="icon">edit</md-icon>Edit
          </md-text-button>
          <md-text-button onClick={() => remove(r)}>
            <md-icon slot="icon">delete</md-icon>Delete
          </md-text-button>
        </>
      ),
    };
  };
  const all = list.every((r) => picked.has(r.id));
  const remove = async (r: Row) => {
    const name = String(r.data[title.key] ?? "").trim() || "This row";
    if (!(await confirm({ title: "Delete This Row?", message: `${name} comes out of ${section.name} and out of every total. This can't be undone.`, action: "Delete" }))) return;
    try {
      await del(`/sections/${section.id}/rows/${r.id}`);
      reload();
      say("Row deleted");
    } catch (e) {
      say((e as Error).message, true);
    }
  };
  return (
    <>
      {confirming}
      {phone ? (
        <RowCards cards={list.slice(0, shown).map(card)} />
      ) : (
        <div className="tw">
          <table className="dt">
            <thead>
              <tr>
                {!section.grouped && (
                  <th className="ck">
                    <md-checkbox
                      checked={all}
                      indeterminate={!all && list.some((r) => picked.has(r.id))}
                      aria-label="Select every row"
                      onChange={() =>
                        onPick(
                          list.map((r) => r.id),
                          !all,
                        )
                      }
                    />
                  </th>
                )}
                {cols.map((f) => (
                  <th key={f.key} className={align(f)}>
                    {f.label}
                  </th>
                ))}
                {!section.grouped && <th />}
              </tr>
            </thead>
            <tbody>
              {list.slice(0, shown).map((r) => (
                <tr key={r.id} className={picked.has(r.id) ? "on" : undefined}>
                  {!section.grouped && (
                    <td className="ck">
                      <md-checkbox checked={picked.has(r.id)} aria-label={`Select ${String(r.data[title.key] ?? "row")}`} onChange={() => onPick([r.id], !picked.has(r.id))} />
                    </td>
                  )}
                  {cols.map((f) => (
                    <td key={f.key} className={`${align(f)}${f.key === lead ? " lead" : ""}`}>
                      <FieldValue field={f} row={r.data} fields={section.fields} />
                      {f.key === "balance" && now(r)}
                    </td>
                  ))}
                  {!section.grouped && (
                    <td className="rowacts">
                      <md-icon-button onClick={() => onEdit(r)} aria-label="Edit row">
                        <md-icon>edit</md-icon>
                      </md-icon-button>
                      <md-icon-button onClick={() => remove(r)} aria-label="Delete row">
                        <md-icon>delete</md-icon>
                      </md-icon-button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.length > shown && (
        <md-text-button onClick={() => setShown((n) => n + PAGE)}>
          Show {Math.min(PAGE, list.length - shown)} more of {list.length - shown}
        </md-text-button>
      )}
    </>
  );
}

function Holdings({ holdings, open, onToggle }: { holdings: Holding[]; open: boolean; onToggle: () => void }) {
  const phone = usePhone();
  const held = holdings.filter((h) => h.quantity > 0);
  if (held.length === 0) return null;
  const name = (h: Holding) => (
    <>
      <span className="nm">
        <Middle text={nameCase(h.name) || h.symbol} />
      </span>
      <span className="sm">{h.symbol}</span>
    </>
  );
  return (
    <div className="card">
      <CardHead
        title="Worked out from the rows"
        help="First in, first out. I can't price a holding without an ISIN; add the ISIN or the exchange symbol to its rows."
        fold={{ open, onToggle, count: held.length, id: "held-b" }}
      />
      {open && (
        <div id="held-b">
          {phone ? (
            <RowCards
              cards={held.map((h) => ({
                key: h.key,
                title: name(h),
                meta: <>Since {date(h.firstDate)}</>,
                figure: (
                  <>
                    <b>{money(h.cost)}</b>
                    <span className="sm">{qty(h.quantity)} held</span>
                  </>
                ),
                details: [
                  ["ISIN", h.isin || <Badge tone="bad">none</Badge>],
                  ["Realised", money(h.realised)],
                ],
              }))}
            />
          ) : (
            <div className="tw">
              <table className="dt">
                <thead>
                  <tr>
                    <th className="l">Holding</th>
                    <th className="l">ISIN</th>
                    <th>Quantity</th>
                    <th>Cost</th>
                    <th>Realised</th>
                    <th className="l">Since</th>
                  </tr>
                </thead>
                <tbody>
                  {held.map((h) => (
                    <tr key={h.key}>
                      <td className="l">
                        <span className="nm">
                          <Middle text={nameCase(h.name) || h.symbol} />
                        </span>
                        <span className="sm">{h.symbol}</span>
                      </td>
                      <td className="l">{h.isin || <Badge tone="bad">none</Badge>}</td>
                      <td className="num">{qty(h.quantity)}</td>
                      <td className="num">{money(h.cost)}</td>
                      <td className="num">{money(h.realised)}</td>
                      <td className="l">{date(h.firstDate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function DataScreen() {
  const p = usePortfolio();
  const { portfolios } = useSession();
  // A grouped portfolio only shows its parts' rows; they are changed in the portfolio each comes from.
  const parts = (p.settings.parts ?? []).flatMap((id) => portfolios.find((x) => x.id === id)?.name ?? []);
  const grouped = useGrouped();
  const say = useSnack();
  const location = useLocation();
  const navigate = useNavigate();
  const sections = useLoad<Section[]>(`/portfolios/${p.id}/sections`);
  const templates = useLoad<Template[]>(`/portfolios/${p.id}/templates`);
  const imports = useLoad<Import[]>(`/portfolios/${p.id}/imports`);
  const spendImports = useLoad<SpendImport[]>(grouped ? null : `/portfolios/${p.id}/spend-imports`);
  const [selected, setSelected] = useState<string | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [viewing, setViewing] = useState<Template | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [fromImport, setFromImport] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [confirm, confirmDialog] = useConfirm();
  const rowsCard = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const st = location.state as { section?: string; action?: "import" | "add"; row?: string } | null;
    if (!st?.section) return;
    setSelected(st.section);
    if (st.row) setEditing(st.row);
    else if (st.action) setOpen(st.action === "add" ? { kind: "row", row: null } : { kind: "import" });
    navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate]);

  const list = sections.data ?? [];
  const section = list.find((s) => s.id === selected) ?? list[0] ?? null;
  const holdings = section && (section.kind === "stocks" || section.kind === "funds" || section.kind === "bonds" || section.kind === "crypto");
  const rows = useLoad<Row[]>(section ? `/sections/${section.id}/rows` : null);
  const held = useLoad<Holding[]>(holdings ? `/sections/${section.id}/holdings` : null);
  // Both cards start shut, except a section with no rows yet, whose entries open on the way to adding the first.
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const sid = section?.id ?? "";
  const entriesOpen = shown[sid] ?? false;
  const heldOpen = shown[`${sid}:held`] ?? false;
  const toggle = (key: string) => setShown((m) => ({ ...m, [key]: !m[key] }));
  useEffect(() => {
    if (sid && rows.data && shown[sid] === undefined) setShown((m) => ({ ...m, [sid]: rows.data!.length === 0 }));
  }, [sid, rows.data, shown]);

  useEffect(() => {
    const row = editing && rows.data?.find((r) => r.id === editing);
    if (!row) return;
    setEditing(null);
    setOpen({ kind: "row", row });
  }, [editing, rows.data]);

  const reloaded = () => {
    rows.reload();
    held.reload();
    sections.reload();
  };
  const changed = () => {
    setOpen(null);
    rows.reload();
    held.reload();
    sections.reload();
    imports.reload();
    templates.reload();
  };

  // Only rows in view count as picked, so nothing hidden by the import view or left over from another section is ever changed.
  const imp = imports.data?.find((i) => i.id === fromImport && i.sectionId === sid && !i.undoneAt);
  const view = rows.data && imp ? rows.data.filter((r) => r.importId === imp.id) : rows.data;
  const sel = (view ?? []).filter((r) => picked.has(r.id)).map((r) => r.id);
  const pick = (ids: string[], on: boolean) =>
    setPicked((was) => {
      const next = new Set(was);
      for (const id of ids) on ? next.add(id) : next.delete(id);
      return next;
    });

  const viewImport = (i: Import) => {
    setSelected(i.sectionId);
    setFromImport(i.id);
    setShown((m) => ({ ...m, [i.sectionId]: true }));
    rowsCard.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  const undoImport = async (i: Import, n: number) => {
    const stay = i.skipped ? ` The ${plural(i.skipped, "row")} already there ${i.skipped === 1 ? "stays" : "stay"}, with any blanks this file filled in.` : "";
    const message = `The ${plural(n, "row")} “${i.source}” added to ${i.sectionName} ${n === 1 ? "comes" : "come"} out together, changed since or not.${stay} Rows this import replaced do not come back.`;
    if (!(await confirm({ title: "Undo This Import?", message, action: `Remove ${plural(n, "row")}`, icon: "undo" }))) return;
    try {
      await del(`/portfolios/${p.id}/imports/${i.id}`);
      setFromImport(null);
      changed();
      say("Import undone");
    } catch (e) {
      say((e as Error).message, true);
    }
  };

  const removeSpendImport = async (i: SpendImport) => {
    if (
      !(await confirm({
        title: "Remove This Import?",
        message: `The ${plural(i.added, "spend")} “${i.source}” brought in ${i.added === 1 ? "comes" : "come"} out of Expenses together.`,
        action: "Remove all",
      }))
    )
      return;
    try {
      await del(`/portfolios/${p.id}/spend-imports/${i.id}`);
      spendImports.reload();
      say("Import removed");
    } catch (e) {
      say((e as Error).message, true);
    }
  };

  const removePicked = async () => {
    if (!section) return;
    const n = plural(sel.length, "row");
    if (
      !(await confirm({
        title: `Remove ${sel.length === 1 ? "1 Row" : `${sel.length} Rows`}?`,
        message: `${sel.length === 1 ? "It comes" : "They come"} out of ${section.name} and out of every total. This can't be undone.`,
        action: `Remove ${n}`,
      }))
    )
      return;
    try {
      await post(`/sections/${section.id}/rows/remove`, { ids: sel });
      setPicked(new Set());
      reloaded();
      say(`${n} removed`);
    } catch (e) {
      say((e as Error).message, true);
    }
  };

  const removeTemplate = async (t: Template) => {
    try {
      await del(`/portfolios/${p.id}/templates/${t.id}`);
      setViewing(null);
      templates.reload();
      say(`Template ${t.name} deleted`);
    } catch (e) {
      say((e as Error).message, true);
    }
  };

  return (
    <>
      <PageHead
        title="Data"
        status={
          grouped
            ? `The rows of ${parts.length ? andList(parts) : "its portfolios"}, each saying whose it is. Change them in the portfolio they come from; holdings moved to another section there stay in their own section here.`
            : "Everything I count comes from these rows."
        }
      >
        {!grouped && (
          <md-filled-button onClick={() => setOpen({ kind: "statement" })}>
            <md-icon slot="icon">upload_file</md-icon>Upload a statement
          </md-filled-button>
        )}
      </PageHead>
      <div className="pick">
        {list.map((s) => (
          <Tile key={s.id} icon={s.icon} title={s.name} pressed={section?.id === s.id} onClick={() => setSelected(s.id)} hint={howFilled(s)}>
            <Counts counts={s.counts} owed={s.valuation === "liability"} />
          </Tile>
        ))}
        {!grouped && <Tile add icon="add" title="New section" hint="Another kind, or one of your own" onClick={() => setOpen({ kind: "section", section: null })} />}
      </div>

      {section && (
        <div className="set-body gap">
          <div className="card" ref={rowsCard}>
            {sel.length > 0 ? (
              <SelectionBar
                count={sel.length}
                total={view?.length ?? 0}
                onAll={() =>
                  pick(
                    (view ?? []).map((r) => r.id),
                    true,
                  )
                }
                onClear={() => setPicked(new Set())}
              >
                <md-filled-button onClick={() => setChanging(true)}>
                  <md-icon slot="icon">edit</md-icon>Change
                </md-filled-button>
                <md-text-button onClick={removePicked}>
                  <md-icon slot="icon">delete</md-icon>Remove
                </md-text-button>
              </SelectionBar>
            ) : (
              <CardHead title={section.name} help={section.description} fold={{ open: entriesOpen, onToggle: () => toggle(sid), count: rows.data?.length, id: "rows-b" }}>
                {!section.grouped && (
                  <div className="acts secacts">
                    <md-icon-button onClick={() => setOpen({ kind: "section", section })} aria-label="Edit section" title="Edit section">
                      <md-icon>tune</md-icon>
                    </md-icon-button>
                    <md-filled-tonal-button onClick={() => setOpen({ kind: "import" })}>
                      <md-icon slot="icon">upload</md-icon>Import
                    </md-filled-tonal-button>
                    <md-text-button onClick={() => setOpen({ kind: "row", row: null })}>Add by hand</md-text-button>
                  </div>
                )}
              </CardHead>
            )}
            {entriesOpen && (
              <div id="rows-b">
                {imp && view && (
                  <Band
                    tone="note"
                    icon="upload_file"
                    title={`${view.length === 1 ? "1 Row" : `${view.length} Rows`} From ${imp.source}`}
                    action={
                      <md-filled-tonal-button onClick={() => undoImport(imp, view.length)}>
                        <md-icon slot="icon">undo</md-icon>Undo import
                      </md-filled-tonal-button>
                    }
                  >
                    Imported {ago(imp.createdAt)}.{" "}
                    <button type="button" className="linkbtn" onClick={() => setFromImport(null)}>
                      Show every row
                    </button>
                  </Band>
                )}
                <Rows key={section.id} section={section} rows={view} reload={rows.reload} onEdit={(row) => setOpen({ kind: "row", row })} picked={picked} onPick={pick} />
              </div>
            )}
          </div>
          {holdings && <Holdings holdings={held.data ?? []} open={heldOpen} onToggle={() => toggle(`${sid}:held`)} />}
          {!grouped && (
            <div className="grid">
              <div className="card s6">
                <CardHead title="Recent imports" />
                <div className="items">
                  {(imports.data ?? []).slice(0, 8).map((i) => (
                    <Item
                      key={i.id}
                      icon={i.undoneAt ? "undo" : "upload_file"}
                      tone={i.undoneAt ? "idle" : undefined}
                      title={i.sectionName}
                      detail={`${i.source} · ${i.added} added${i.skipped ? `, ${i.skipped} already there` : ""} · ${i.undoneAt ? `undone ${ago(i.undoneAt)}` : ago(i.createdAt)}`}
                      chevron={!i.undoneAt}
                      onClick={i.undoneAt ? undefined : () => viewImport(i)}
                    />
                  ))}
                  {(spendImports.data ?? []).slice(0, 8).map((i) => (
                    <Item
                      key={i.id}
                      icon="receipt_long"
                      title="Expenses"
                      detail={`${i.source} · ${i.added} added${i.skipped ? `, ${i.skipped} already there` : ""} · ${ago(i.createdAt)}`}
                      chevron
                      onClick={() => removeSpendImport(i)}
                    />
                  ))}
                </div>
                {(imports.data ?? []).length + (spendImports.data ?? []).length === 0 && <p className="help">Nothing imported yet.</p>}
              </div>
              <div className="card s6">
                <CardHead title="Templates" />
                <div className="items">
                  {(templates.data ?? []).map((t) => (
                    <Item
                      key={t.id}
                      icon="description"
                      title={t.name}
                      detail={`${t.kind} · ${t.payload.processed || !t.payload.script ? "matches columns" : "tidies rows"} · ${Object.values(t.payload.mapping).filter(Boolean).length} columns`}
                      chevron
                      onClick={() => setViewing(t)}
                    />
                  ))}
                </div>
                {(templates.data ?? []).length === 0 && <p className="help">Turn on Save as a template on the last step of an import to reuse its columns and rules next time.</p>}
              </div>
            </div>
          )}
        </div>
      )}

      {viewing && <TemplateDialog template={viewing} onClose={() => setViewing(null)} onDelete={() => removeTemplate(viewing)} />}
      {open?.kind === "statement" && <StatementDialog portfolioId={p.id} onClose={() => setOpen(null)} onDone={changed} />}
      {open?.kind === "import" && section && (
        <ImportDialog target={{ kind: "section", section, undo: (i) => void undoImport({ ...i, sectionName: section.name }, i.added) }} onClose={() => setOpen(null)} onDone={changed} />
      )}
      {changing && section && (
        <ChangeRowsDialog
          section={section}
          ids={sel}
          onClose={() => setChanging(false)}
          onDone={() => {
            setChanging(false);
            setPicked(new Set());
            reloaded();
          }}
        />
      )}
      {confirmDialog}
      {open?.kind === "row" && section && <RowDialog section={section} row={open.row} onClose={() => setOpen(null)} onDone={changed} onAdded={reloaded} />}
      {open?.kind === "section" && (
        <SectionDialog
          portfolioId={p.id}
          section={open.section}
          existing={list.map((s) => s.kind)}
          onClose={() => setOpen(null)}
          onDone={(id) => {
            if (id) setSelected(id);
            changed();
          }}
        />
      )}
    </>
  );
}
