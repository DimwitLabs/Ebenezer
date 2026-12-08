import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import Counts from "../components/Counts";
import ImportDialog from "../components/ImportDialog";
import { Badge } from "../design-system/Badge";
import { CardHead } from "../design-system/CardHead";
import { PageHead } from "../design-system/PageHead";
import { Item } from "../design-system/Item";
import { align, FieldValue, shownFields } from "../design-system/FieldCell";
import { Middle } from "../design-system/Middle";
import { RowCards, type RowCard } from "../design-system/RowCards";
import { Tile } from "../design-system/Tile";
import RowDialog from "../components/RowDialog";
import SectionDialog from "../components/SectionDialog";
import StatementDialog from "../components/StatementDialog";
import { useSnack } from "../design-system/Snack";
import TemplateDialog from "../components/TemplateDialog";
import { del, type Holding, type Import, type Row, type Section, type Template } from "../lib/api";
import { ago, andList, date, money, nameCase, qty, toNumber } from "../lib/format";
import { useLoad, usePhone } from "../lib/hooks";
import { useGrouped, usePortfolio, useSession } from "../lib/session";

type Open = { kind: "import" } | { kind: "statement" } | { kind: "row"; row: Row | null } | { kind: "section"; section: Section | null } | null;

const PAGE = 100;

function Rows({ section, rows, reload, onEdit }: { section: Section; rows: Row[] | null; reload: () => void; onEdit: (r: Row) => void }) {
  const say = useSnack();
  const phone = usePhone();
  const [shown, setShown] = useState(PAGE);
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
  const card = (r: Row): RowCard => {
    const q = toNumber(String(r.data.quantity ?? ""));
    const pr = toNumber(String(r.data.price ?? ""));
    return {
      key: r.id,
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
  const remove = async (r: Row) => {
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
      {phone ? (
        <RowCards cards={list.slice(0, shown).map(card)} />
      ) : (
        <div className="tw">
          <table className="dt">
            <thead>
              <tr>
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
                <tr key={r.id}>
                  {cols.map((f) => (
                    <td key={f.key} className={`${align(f)}${f.key === lead ? " lead" : ""}`}>
                      <FieldValue field={f} row={r.data} fields={section.fields} />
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
  const [selected, setSelected] = useState<string | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [viewing, setViewing] = useState<Template | null>(null);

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

  const changed = () => {
    setOpen(null);
    rows.reload();
    held.reload();
    sections.reload();
    imports.reload();
    templates.reload();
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
          <Tile
            key={s.id}
            icon={s.icon}
            title={s.name}
            pressed={section?.id === s.id}
            onClick={() => setSelected(s.id)}
            hint={`${s.rows} row${s.rows === 1 ? "" : "s"}${s.holdings > 0 ? ` · ${s.holdings} holding${s.holdings === 1 ? "" : "s"}` : ""} · ${s.lastImport ? `imported ${ago(s.lastImport)}` : "nothing imported"}`}
          >
            <Counts counts={s.counts} owed={s.valuation === "liability"} />
          </Tile>
        ))}
        {!grouped && <Tile add icon="add" title="New section" hint="Another kind, or one of your own" onClick={() => setOpen({ kind: "section", section: null })} />}
      </div>

      {section && (
        <div className="set-body gap">
          <div className="card">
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
            {entriesOpen && (
              <div id="rows-b">
                <Rows key={section.id} section={section} rows={rows.data} reload={rows.reload} onEdit={(row) => setOpen({ kind: "row", row })} />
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
                    <Item key={i.id} icon="upload_file" title={i.sectionName} detail={`${i.source} · ${i.added} added${i.skipped ? `, ${i.skipped} already there` : ""} · ${ago(i.createdAt)}`} />
                  ))}
                </div>
                {(imports.data ?? []).length === 0 && <p className="help">Nothing imported yet.</p>}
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
      {open?.kind === "import" && section && <ImportDialog target={{ kind: "section", section }} onClose={() => setOpen(null)} onDone={changed} />}
      {open?.kind === "row" && section && <RowDialog section={section} row={open.row} onClose={() => setOpen(null)} onDone={changed} />}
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
