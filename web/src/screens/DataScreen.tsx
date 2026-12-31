import { Button, DataTable, Icon, IconButton, SectionCard, type Column } from "@dimwitlabs/youdimwit";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import ChangeRowsDialog from "../components/ChangeRowsDialog";
import Counts from "../components/Counts";
import ImportDialog from "../components/ImportDialog";
import { Badge } from "../design-system/Badge";
import { Band } from "../design-system/Band";
import { useConfirm } from "../design-system/Confirm";
import { PageHead } from "../design-system/PageHead";
import { Item } from "../design-system/Item";
import { align, FieldValue, shownFields } from "../design-system/FieldCell";
import { Middle } from "../design-system/Middle";
import { Tile } from "../design-system/Tile";
import RowDialog from "../components/RowDialog";
import SectionDialog from "../components/SectionDialog";
import StatementDialog from "../components/StatementDialog";
import { useSnack } from "../design-system/Snack";
import TemplateDialog from "../components/TemplateDialog";
import { del, post, type Field, type Holding, type Import, type Row, type Section, type SpendImport, type Template } from "../lib/api";
import { ago, andList, date, money, nameCase, plural, qty, toNumber } from "../lib/format";
import { howFilled } from "../lib/rows";
import { useLoad } from "../lib/hooks";
import { useGrouped, usePortfolio, useSession } from "../lib/session";

type Open = { kind: "import" } | { kind: "statement" } | { kind: "row"; row: Row | null } | { kind: "section"; section: Section | null } | null;

const PAGE = 100;

interface RowsProps {
  section: Section;
  rows: Row[] | null;
  reload: () => void;
  onEdit: (r: Row) => void;
  picked: Set<string>;
  onPicked: (next: Set<string>) => void;
  /** What to do with the picked rows. */
  actions: ReactNode;
}

function Rows({ section, rows, reload, onEdit, picked, onPicked, actions }: RowsProps) {
  const say = useSnack();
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
  // A balance is what you set on its day; what it stands at after the spends paid from it since is shown under it, as every total counts it. A phone has room for the figure alone.
  const now = (r: Row, brief?: boolean) => {
    const set = toNumber(String(r.data.balance ?? ""));
    return r.spent && set !== null ? <span className="sm">{`${money(set - r.spent)} now${brief ? "" : `, after ${money(r.spent)} spent`}`}</span> : null;
  };
  const show = (f: Field, r: Row) => <FieldValue field={f} row={r.data} fields={section.fields} />;
  // Quantity and price make one figure on a card, which the quantity's column carries.
  const worth = (r: Row) => {
    const q = toNumber(String(r.data.quantity ?? ""));
    const pr = toNumber(String(r.data.price ?? ""));
    return q !== null && pr !== null ? (
      <Figure
        value={money(q * pr)}
        sub={
          <>
            {qty(q)} × {show(byKey("price")!, r)}
          </>
        }
      />
    ) : null;
  };
  const column = (f: Field): Column<Row> => ({
    key: f.key,
    header: f.label,
    numeric: align(f) === "num",
    cell: (r) => (
      <div className={f.key === lead ? "lead" : undefined}>
        {show(f, r)}
        {f.key === "balance" && now(r)}
      </div>
    ),
    ...(f === title
      ? { role: "title", card: (r) => show(f, r) }
      : f === when || f === tag
        ? { role: "meta", card: (r) => (r.data[f.key] ? (f === when ? date(String(r.data[f.key])) : show(f, r)) : null) }
        : trade && f.key === "quantity"
          ? { role: "value", card: worth }
          : trade && f.key === "price"
            ? { role: "none" }
            : f === figure
              ? {
                  role: "value",
                  card: (r) => (
                    <b>
                      {f.type === "money" && r.data[f.key] ? "₹" : ""}
                      {show(f, r)}
                      {f.key === "balance" && now(r, true)}
                    </b>
                  ),
                }
              : { card: (r) => show(f, r) }),
  });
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
      <DataTable
        label={section.name}
        variant="outlined"
        narrow="cards"
        rows={list.slice(0, shown)}
        rowKey={(r) => r.id}
        columns={[
          ...cols.map(column),
          ...(section.grouped
            ? []
            : [
                {
                  key: "actions",
                  header: "",
                  role: "actions" as const,
                  numeric: true,
                  width: "1%",
                  cell: (r: Row) => (
                    <>
                      <IconButton onClick={() => onEdit(r)} aria-label="Edit row" icon={<Icon>edit</Icon>} />
                      <IconButton onClick={() => remove(r)} aria-label="Delete row" icon={<Icon>delete</Icon>} />
                    </>
                  ),
                  card: (r: Row) => (
                    <>
                      <Button variant="text" onClick={() => onEdit(r)} icon={<Icon>edit</Icon>}>
                        Edit
                      </Button>
                      <Button variant="text" onClick={() => remove(r)} icon={<Icon>delete</Icon>}>
                        Delete
                      </Button>
                    </>
                  ),
                },
              ]),
        ]}
        selected={section.grouped ? undefined : picked}
        onSelectedChange={section.grouped ? undefined : onPicked}
        allKeys={list.map((r) => r.id)}
        selectAllLabel={(n) => `Select all ${n}`}
        selectionActions={list.some((r) => picked.has(r.id)) ? actions : undefined}
      />
      {list.length > shown && (
        <Button variant="text" onClick={() => setShown((n) => n + PAGE)}>
          Show {Math.min(PAGE, list.length - shown)} more of {list.length - shown}
        </Button>
      )}
    </>
  );
}

const Figure = ({ value, sub }: { value: string; sub: ReactNode }) => (
  <>
    <b>{value}</b>
    <span className="sm">{sub}</span>
  </>
);

function Holdings({ holdings, open, onToggle }: { holdings: Holding[]; open: boolean; onToggle: () => void }) {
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
    <SectionCard
      className="card"
      collapsible
      toggle="header"
      title="Worked out from the rows"
      note="First in, first out. I can't price a holding without an ISIN; add the ISIN or the exchange symbol to its rows."
      count={held.length.toLocaleString("en-IN")}
      open={open}
      onToggle={onToggle}
    >
      <DataTable
        label="Worked out from the rows"
        variant="outlined"
        narrow="cards"
        rows={held}
        rowKey={(h) => h.key}
        columns={[
          { key: "name", header: "Holding", role: "title", cell: name },
          { key: "isin", header: "ISIN", cell: (h) => h.isin || <Badge tone="bad">none</Badge> },
          { key: "quantity", header: "Quantity", numeric: true, role: "value", cell: (h) => qty(h.quantity), card: (h) => <Figure value={money(h.cost)} sub={`${qty(h.quantity)} held`} /> },
          { key: "cost", header: "Cost", numeric: true, cell: (h) => money(h.cost), role: "none" },
          { key: "realised", header: "Realised", numeric: true, cell: (h) => money(h.realised) },
          { key: "firstDate", header: "Since", role: "meta", cell: (h) => date(h.firstDate), card: (h) => `Since ${date(h.firstDate)}` },
        ]}
      />
    </SectionCard>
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
  const rowsCard = useRef<HTMLElement>(null);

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
          <Button onClick={() => setOpen({ kind: "statement" })} icon={<Icon>upload_file</Icon>}>
            Upload a statement
          </Button>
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
          <SectionCard
            ref={rowsCard}
            className="card"
            collapsible
            toggle="header"
            title={section.name}
            note={section.description || undefined}
            count={rows.data?.length.toLocaleString("en-IN")}
            open={entriesOpen}
            onToggle={() => toggle(sid)}
            actions={
              !section.grouped && (
                <>
                  <IconButton onClick={() => setOpen({ kind: "section", section })} aria-label="Edit section" title="Edit section" icon={<Icon>tune</Icon>} />
                  <Button variant="tonal" onClick={() => setOpen({ kind: "import" })} icon={<Icon>upload</Icon>}>
                    Import
                  </Button>
                  <Button variant="text" onClick={() => setOpen({ kind: "row", row: null })}>
                    Add by hand
                  </Button>
                </>
              )
            }
          >
            {imp && view && (
              <Band
                tone="note"
                icon="upload_file"
                title={`${view.length === 1 ? "1 Row" : `${view.length} Rows`} From ${imp.source}`}
                action={
                  <Button variant="tonal" onClick={() => undoImport(imp, view.length)} icon={<Icon>undo</Icon>}>
                    Undo import
                  </Button>
                }
              >
                Imported {ago(imp.createdAt)}.{" "}
                <button type="button" className="linkbtn" onClick={() => setFromImport(null)}>
                  Show every row
                </button>
              </Band>
            )}
            <Rows
              key={section.id}
              section={section}
              rows={view}
              reload={rows.reload}
              onEdit={(row) => setOpen({ kind: "row", row })}
              picked={picked}
              onPicked={setPicked}
              actions={
                <>
                  <Button onClick={() => setChanging(true)} icon={<Icon>edit</Icon>}>
                    Change
                  </Button>
                  <Button variant="text" onClick={removePicked} icon={<Icon>delete</Icon>}>
                    Remove
                  </Button>
                </>
              }
            />
          </SectionCard>
          {holdings && <Holdings holdings={held.data ?? []} open={heldOpen} onToggle={() => toggle(`${sid}:held`)} />}
          {!grouped && (
            <div className="grid">
              <SectionCard className="card s6" title="Recent imports">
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
              </SectionCard>
              <SectionCard className="card s6" title="Templates">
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
              </SectionCard>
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
