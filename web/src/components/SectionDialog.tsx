import { Button, Icon, IconButton, Radio } from "@dimwitlabs/youdimwit";
import { useState } from "react";

import { del, patch, post, type Field, type FieldType, type Section } from "../lib/api";
import { OWN_FIELDS, slug, toldSection } from "../lib/section";
import { usePortfolio, useSession } from "../lib/session";
import { sentence } from "../lib/format";
import Dialog from "../design-system/Dialog";
import { DialogActions } from "../design-system/DialogActions";
import { Select, SwitchRow, TextField } from "../design-system/Fields";
import { IconPicker } from "../design-system/IconPicker";
import { More } from "../design-system/More";
import { Segmented } from "../design-system/Segmented";
import { Tile } from "../design-system/Tile";
import { useSnack } from "../design-system/Snack";
import { useConfirm } from "../design-system/Confirm";
import { TellRow } from "./RowDialog";

const NOTE_HINT: Record<string, string> = {
  stocks: "Long-term picks. I rarely sell.",
  funds: "SIPs for retirement, untouched till 2045.",
  deposits: "Emergency money, never locked beyond a year.",
  savings: "Salary account and the joint household one.",
  bonds: "SGBs held to maturity for the tax-free gain.",
  crypto: "A small bet, never more than 5% of what I own.",
  gold: "Only the coins are savings; the jewellery stays in the family.",
  loans: "Home loan. Prepaying ₹1L each March.",
  property: "The flat we live in. Not for sale.",
  insurance: "Term plan for me; health cover through work too.",
};

const ICONS = [
  "home",
  "apartment",
  "landscape",
  "directions_car",
  "two_wheeler",
  "diamond",
  "watch",
  "palette",
  "savings",
  "account_balance",
  "payments",
  "credit_card",
  "request_quote",
  "receipt_long",
  "real_estate_agent",
  "agriculture",
  "storefront",
  "business_center",
  "handshake",
  "school",
  "health_and_safety",
  "shield",
  "elderly",
  "child_care",
  "flight",
  "currency_bitcoin",
  "toll",
  "workspace_premium",
  "inventory_2",
  "forest",
  "solar_power",
  "redeem",
  "volunteer_activism",
  "pets",
  "music_note",
  "sports_esports",
  "local_shipping",
  "star",
];

const TYPE_LABEL: Record<FieldType, string> = { text: "Text", number: "Number", money: "Money", date: "Date", percent: "Percent", choice: "Choice" };

interface Props {
  portfolioId: string;
  section: Section | null;
  existing?: string[];
  onClose: () => void;
  onDone: (id?: string) => void;
}

export default function SectionDialog({ portfolioId, section, existing = [], onClose, onDone }: Props) {
  const [confirm, confirmDialog] = useConfirm();
  const { catalogue } = useSession();
  const say = useSnack();
  const editing = section !== null;
  const [kind, setKind] = useState(section?.kind ?? "");
  const [name, setName] = useState(section?.name ?? "");
  const [icon, setIcon] = useState(section?.icon ?? "star");
  const [description, setDescription] = useState(section?.description ?? "");
  const [counts, setCounts] = useState(section?.counts ?? true);
  const [valuation, setValuation] = useState(section?.valuation === "rate" || section?.valuation === "none" ? section.valuation : "manual");
  const [rate, setRate] = useState(section?.rate !== null && section?.rate !== undefined ? String(section.rate) : "8");
  const [fields, setFields] = useState<Field[]>(section?.kind === "custom" ? section.fields : OWN_FIELDS);
  const [valueField, setValueField] = useState(section?.valueField || "value");
  const [costField, setCostField] = useState(section?.costField || "cost");
  const [dateField, setDateField] = useState(section?.dateField || "bought_on");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const p = usePortfolio();
  const [how, setHow] = useState<"tell" | "form">("tell");
  const [noAI, setNoAI] = useState<string | null>(null);
  const [told, setTold] = useState(false);
  const custom = kind === "custom";
  const canTell = custom && !editing && p.settings.ai !== "none" && noAI === null;
  const telling = canTell && how === "tell";
  const saved = new Set(section?.fields.map((f) => f.key));
  const ofType = (...types: FieldType[]) => fields.filter((f) => f.label.trim() && types.includes(f.type));

  const pickKind = (k: string) => {
    setKind(k);
    const def = catalogue?.kinds.find((x) => x.key === k);
    if (def && k !== "custom") {
      setName(def.name);
      setIcon(def.icon);
    } else {
      setName("");
    }
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    const body: Record<string, unknown> = { name, icon, description, counts };
    if (custom) {
      Object.assign(body, {
        valuation,
        rate: valuation === "rate" ? Number(rate) : null,
        fields: fields.filter((f) => f.label.trim()),
        valueField: valuation === "manual" ? valueField : "",
        costField: valuation === "none" ? "" : costField,
        dateField: valuation === "none" ? "" : dateField,
      });
    }
    try {
      if (editing) {
        await patch(`/sections/${section.id}`, body);
        say("Section saved");
        onDone();
      } else {
        const s = await post<Section>(`/portfolios/${portfolioId}/sections`, { ...body, kind });
        say(`${s.name} added`);
        onDone(s.id);
      }
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const addTold = async (row: Record<string, string>) => {
    const t = toldSection(row);
    const valued = t.valuation !== "none";
    const s = await post<Section>(`/portfolios/${portfolioId}/sections`, {
      kind,
      icon,
      name: t.name,
      description: t.description,
      counts: t.counts,
      valuation: t.valuation,
      rate: t.valuation === "rate" ? Number(t.rate) : null,
      fields: t.fields,
      valueField: t.valuation === "manual" ? "value" : "",
      costField: valued ? "cost" : "",
      dateField: valued ? "bought_on" : "",
    });
    say(`${s.name} added`);
    onDone(s.id);
  };

  const toForm = (row: Record<string, string>) => {
    const t = toldSection(row);
    setName(t.name);
    setDescription(t.description);
    setCounts(t.counts);
    setValuation(t.valuation);
    setRate(t.rate);
    setFields(t.fields);
    setTold(true);
    setHow("form");
  };

  const remove = async () => {
    if (
      !section ||
      !(await confirm({
        title: `Delete ${section.name}?`,
        message: section.rows
          ? `Its ${section.rows.toLocaleString("en-IN")} ${section.rows === 1 ? "row goes" : "rows go"} with it. This can't be undone.`
          : "It has no rows yet. This can't be undone.",
        action: "Delete",
      }))
    )
      return;
    try {
      await del(`/sections/${section.id}`);
      say(`${section.name} deleted`);
      onDone();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const fieldSelect = (label: string, value: string, set: (v: string) => void, options: Field[]) => (
    <Select value={value} onChange={set} label={label} options={options.map((f) => ({ value: f.key, label: f.label }))} />
  );

  const nameField = <TextField label="Name" value={name} onChange={setName} maxLength={60} placeholder={custom ? "e.g. Watches" : undefined} />;
  const notes = (
    <TextField
      type="textarea"
      rows={3}
      label="Notes for Ebenezer"
      value={description}
      onChange={setDescription}
      maxLength={2000}
      placeholder={`e.g. ${NOTE_HINT[kind] ?? "What it is and how you think about it."}`}
    />
  );
  const counted = <SwitchRow checked={counts} onChange={setCounts} title="Count it in net worth" detail={counts ? "Included in totals and wealth XIRR." : "Tracked here but left out of totals."} />;
  const icons = (
    <div>
      <p className="label">Icon</p>
      <IconPicker icons={ICONS} value={icon} onChange={setIcon} />
    </div>
  );

  return (
    <Dialog
      title={editing ? `Edit ${section.name}` : "New section"}
      icon={editing || kind ? icon : "add"}
      narrow={custom}
      onClose={onClose}
      footer={
        telling ? undefined : (
          <DialogActions
            remove={editing ? { label: "Delete section", onClick: () => void remove() } : undefined}
            onCancel={onClose}
            label={editing ? "Save" : "Add section"}
            onClick={() => void save()}
            disabled={busy || !kind || !name.trim()}
          />
        )
      }
    >
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!editing && !kind && (
        <div className="pick">
          {catalogue?.kinds.map((k) => {
            const taken = k.key !== "custom" && existing.includes(k.key);
            return <Tile key={k.key} icon={k.icon} title={k.name} hint={taken ? "Already added" : k.hint} disabled={taken} onClick={() => pickKind(k.key)} />;
          })}
        </div>
      )}
      {kind && !custom && (
        <div className="two">
          <div>
            {nameField}
            {notes}
            {counted}
          </div>
          {icons}
        </div>
      )}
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
      {telling && (
        <TellRow chat={`/portfolios/${portfolioId}/sections/chat`} fields={catalogue?.sectionFields ?? []} what="the section" added="Section added" add={addTold} onForm={toForm} onNoAI={setNoAI} />
      )}
      {custom && !telling && (
        <>
          {noAI && <p className="help">{sentence(noAI)}</p>}
          {nameField}
          <p className="label gap">How it is valued</p>
          {(
            [
              ["manual", "By your own figure", "You keep a value up to date."],
              ["rate", "Grows at a rate", "Cost compounds yearly from the date bought."],
              ["none", "Not valued", "A list you keep, with no money attached."],
            ] as const
          ).map(([v, title, detail]) => (
            <label key={v} className="radio">
              <Radio name="valuation" value={v} checked={valuation === v} onChange={() => setValuation(v)} />
              <span>
                <b>{title}</b>
                <span>{detail}</span>
              </span>
            </label>
          ))}
          {valuation === "rate" && <TextField label="Rate a year, %" inputMode="decimal" value={rate} onChange={setRate} />}
          <More label="Notes, icon and fields" open={editing || told}>
            {notes}
            {counted}
            {icons}
            <div>
              <p className="label">Fields</p>
              {fields.map((f, i) => (
                <div className="frow" key={i}>
                  <TextField
                    className="compact"
                    value={f.label}
                    placeholder="Label"
                    onChange={(v) => setFields((fs) => fs.map((x, j) => (j === i ? { ...x, label: v, key: saved.has(x.key) ? x.key : slug(v) } : x)))}
                    aria-label="Field label"
                  />
                  <Select
                    className="compact"
                    value={f.type}
                    onChange={(v) => setFields((fs) => fs.map((x, j) => (j === i ? { ...x, type: v as FieldType } : x)))}
                    aria-label="Field type"
                    options={(catalogue?.fieldTypes ?? []).map((t) => ({ value: t, label: TYPE_LABEL[t] }))}
                  />
                  <IconButton onClick={() => setFields((fs) => fs.filter((_, j) => j !== i))} aria-label="Remove field" icon={<Icon>delete</Icon>} />
                </div>
              ))}
              <Button variant="text" onClick={() => setFields((fs) => [...fs, { key: "", label: "", type: "text" }])} icon={<Icon>add</Icon>}>
                Add a field
              </Button>
              {editing && <p className="help">Renaming a field keeps its data. Removing one hides it from the table but the rows keep their old values.</p>}
            </div>
            {valuation !== "none" && (
              <div className="fields2">
                {valuation === "manual" && fieldSelect("Value comes from", valueField, setValueField, ofType("money", "number"))}
                {fieldSelect("Cost comes from", costField, setCostField, ofType("money", "number"))}
                {fieldSelect("Bought on comes from", dateField, setDateField, ofType("date"))}
              </div>
            )}
          </More>
        </>
      )}
      {confirmDialog}
    </Dialog>
  );
}
