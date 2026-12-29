import { Button, Icon, Switch } from "@dimwitlabs/youdimwit";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { del, get, post, put, type Card, type CardKind, type CardTerms, type Expenses } from "../lib/api";
import { money, sentence } from "../lib/format";
import { spendsCsv, type CardStatement } from "../lib/cardStatement";
import { usePortfolio, useSession, useTo } from "../lib/session";
import { cardOnPage, isoDay, todayISO, toTime } from "../lib/spends";
import { CardFace, COLOURS, faceBackground, NETWORKS } from "./CardFace";
import { TellRow } from "./RowDialog";
import { Band } from "../design-system/Band";
import { Part } from "../design-system/Part";
import { useConfirm } from "../design-system/Confirm";
import { ColourPicker } from "../design-system/ColourPicker";
import { DialogActions } from "../design-system/DialogActions";
import Spinner from "../design-system/Spinner";
import { Stats } from "../design-system/Stat";
import Dialog from "../design-system/Dialog";
import { Label, Select, TextField } from "../design-system/Fields";
import { Segmented } from "../design-system/Segmented";
import { useSnack } from "../design-system/Snack";

const num = (v: string) => {
  const n = Number(v.replace(/[,₹\s%]/g, ""));
  return v.trim() && Number.isFinite(n) ? n : null;
};

const text = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));

// The most recent statement on that day of the month, so a new card starts from the statement in hand.
function lastStatementOn(day: number): string {
  const t = new Date(toTime(todayISO()));
  for (let back = 0; back < 2; back++) {
    const y = t.getUTCFullYear();
    const m = t.getUTCMonth() - back;
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    const d = Date.UTC(y, m, Math.min(day, last));
    if (d <= toTime(todayISO())) return isoDay(d);
  }
  return todayISO();
}

/** `statement` is one just read from a PDF: what it gives is filled in over the card's own figures, and its spends get a bar that saves the card and opens the Expenses import. */
export default function CardDialog({
  card,
  statement,
  onUpload,
  onClose,
  onSaved,
}: {
  card: Card | null;
  statement?: CardStatement;
  onUpload: () => void;
  onClose: () => void;
  onSaved: (e: Expenses) => void;
}) {
  const p = usePortfolio();
  const { catalogue } = useSession();
  const say = useSnack();
  const [confirm, confirming] = useConfirm();
  const [kind, setKind] = useState<CardKind>(card?.kind ?? "credit");
  const st = statement;
  // A newer statement's total already holds what was paid and spent against the one before it.
  const newer = !!st?.on && (!card || st.on > card.statementOn.slice(0, 10));
  const navigate = useNavigate();
  const to = useTo();
  const [bank, setBank] = useState(card?.bank ?? st?.bank ?? "");
  const [name, setName] = useState(card?.name ?? st?.name ?? "");
  const [nickname, setNickname] = useState(card?.nickname ?? "");
  const [network, setNetwork] = useState(card?.network || st?.network || "visa");
  const [color, setColor] = useState(card?.color ?? COLOURS[0]);
  const [day, setDay] = useState(st?.on ? String(Number(st.on.slice(8))) : text(card?.statementDay));
  const [due, setDue] = useState(text(st?.on && st.due ? Math.round((toTime(st.due) - toTime(st.on)) / 86400000) : (card?.dueDays ?? 20)));
  const [limit, setLimit] = useState(text(st?.limit ?? card?.limit));
  const [interest, setInterest] = useState(text(card?.interest));
  const [fee, setFee] = useState(text(card?.annualFee));
  const [balance, setBalance] = useState(text(st?.balance ?? card?.statementBalance ?? 0));
  const [paid, setPaid] = useState(text(newer ? 0 : (card?.paid ?? 0)));
  const [before, setBefore] = useState(text(newer ? 0 : (card?.spentBefore ?? 0)));
  const [on, setOn] = useState(st?.on ?? (card ? card.statementOn.slice(0, 10) : ""));
  const [terms, setTerms] = useState<CardTerms | null>(null);
  const [looking, setLooking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [withSpends, setWithSpends] = useState(false);
  const [how, setHow] = useState<"tell" | "form">("tell");
  // Set once the server says no model is connected: from then on this is a form, with its reason shown once.
  const [noAI, setNoAI] = useState<string | null>(null);
  const canTell = !card && !statement && p.settings.ai !== "none" && noAI === null;
  const telling = canTell && how === "tell";
  const [error, setError] = useState<string | null>(null);

  const statementDay = num(day);
  const shownOn = on || (statementDay && statementDay >= 1 && statementDay <= 31 ? lastStatementOn(statementDay) : "");

  const look = async () => {
    setLooking(true);
    setError(null);
    try {
      setTerms(await post<CardTerms>(`/portfolios/${p.id}/cards/terms`, { bank, name }));
    } catch {
      // A lookup that broke and one that found nothing leave you in the same place, so both offer the statement.
      setTerms({ found: false, interest: null, annualFee: null, dueDays: null, lateFee: "", source: "" });
    } finally {
      setLooking(false);
    }
  };

  // What was found, or not, was for the card as it was named then.
  const renamed = (set: (v: string) => void) => (v: string) => {
    set(v);
    setTerms(null);
  };

  const fill = () => {
    if (!terms) return;
    if (terms.interest !== null) setInterest(String(terms.interest));
    if (terms.annualFee !== null) setFee(String(terms.annualFee));
    if (terms.dueDays !== null) setDue(String(terms.dueDays));
    say("Filled in from the usual terms");
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const body = {
        kind,
        bank,
        name,
        nickname,
        network,
        color,
        limit: kind === "credit" ? num(limit) : null,
        statementDay: statementDay ?? 0,
        dueDays: num(due) ?? 0,
        interest: kind === "credit" ? num(interest) : null,
        annualFee: num(fee),
        statementOn: shownOn,
        statementBalance: num(balance) ?? 0,
        paid: num(paid) ?? 0,
        spentBefore: num(before) ?? 0,
      };
      const e = card ? await put<Expenses>(`/portfolios/${p.id}/cards/${card.id}`, body) : await post<Expenses>(`/portfolios/${p.id}/cards`, body);
      onSaved(e);
      say(card ? "Card saved" : `${name} added`);
      if (statement && withSpends) {
        const id = card?.id ?? e.cards.filter((c) => c.bank === bank && c.name === name).at(-1)?.id;
        const paidFrom = e.methods.find((m) => m.key === `card:${id}`)?.name ?? (nickname || name);
        navigate(to("/expenses"), { state: { show: "led", statement: { name: `${name} statement.csv`, text: spendsCsv(statement, paidFrom) } } });
        return;
      }
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  // A told card is saved the way an imported one is, so both take the same defaults and pass the same checks.
  const addTold = async (row: Record<string, string>) => {
    const r = await post<{ added: number }>(`/portfolios/${p.id}/cards/import`, { rows: [row] });
    if (!r.added) throw new Error("You already have that card.");
    onSaved(await get<Expenses>(`/portfolios/${p.id}/expenses`));
    say(`${row.name} added`);
  };

  const toForm = (row: Record<string, string>) => {
    setKind(row.kind === "charge" ? "charge" : "credit");
    setNetwork(NETWORKS.some(([key]) => key === row.network) ? row.network : "other");
    setBank(row.bank ?? "");
    setName(row.name ?? "");
    setNickname(row.nickname ?? "");
    setDay(row.statement_day ?? "");
    if (row.due_days) setDue(row.due_days);
    setLimit(row.limit ?? "");
    setInterest(row.interest ?? "");
    setFee(row.annual_fee ?? "");
    if (row.statement_balance) setBalance(row.statement_balance);
    if (row.statement_on) setOn(row.statement_on);
    if (row.paid) setPaid(row.paid);
    if (row.spent_before) setBefore(row.spent_before);
    if (row.color) setColor(row.color);
    setHow("form");
  };

  const remove = async () => {
    if (!card || !(await confirm({ title: `Remove ${card.name}?`, message: "Its spends stay in the ledger, with no card against them.", action: "Remove" }))) return;
    try {
      onSaved(await del<Expenses>(`/portfolios/${p.id}/cards/${card.id}`));
      say("Card removed");
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const unready = busy || !bank.trim() || !name.trim() || !statementDay || (kind === "credit" && !num(limit));
  const spends = statement?.spends.length ?? 0;

  return (
    <Dialog
      title={card ? `Edit ${card.name}` : "Add a card"}
      icon="add_card"
      narrow
      onClose={onClose}
      footer={
        telling ? undefined : (
          <DialogActions
            remove={card ? { label: "Remove", onClick: () => void remove() } : undefined}
            onCancel={onClose}
            label={card ? "Save" : "Add card"}
            onClick={() => void save()}
            disabled={unready}
          />
        )
      }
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
        <TellRow chat={`/portfolios/${p.id}/cards/chat`} fields={catalogue?.cardFields ?? []} what="the card" added="Card added" add={addTold} onForm={toForm} onNoAI={setNoAI} />
      ) : (
        <>
          {noAI && <p className="help">{sentence(noAI)}</p>}
          {error && (
            <p className="error" role="alert">
              {sentence(error)}
            </p>
          )}
          <div className="cardtop">
            <CardFace color={color} bank={bank} name={name} nickname={nickname} network={network} />
            <div className="side">
              <div>
                <Label text="Kind" />
                <Segmented
                  label="Kind of card"
                  value={kind}
                  onChange={setKind}
                  options={[
                    [
                      "credit",
                      <>
                        <span className="ms" aria-hidden="true">
                          credit_card
                        </span>
                        Credit
                      </>,
                    ],
                    [
                      "charge",
                      <>
                        <span className="ms" aria-hidden="true">
                          all_inclusive
                        </span>
                        Charge
                      </>,
                    ],
                  ]}
                />
              </div>
              <div>
                <Label text="Colour" />
                <ColourPicker value={color} onChange={setColor} colours={COLOURS.map((c) => ({ value: c, name: c === "metal" ? "Metal" : c, swatch: faceBackground(c) }))} />
              </div>
            </div>
          </div>
          <div className="fields2">
            <TextField label="Bank" value={bank} onChange={renamed(setBank)} maxLength={60} placeholder="HDFC Bank" />
            <TextField label="Card" value={name} onChange={renamed(setName)} maxLength={60} placeholder="Regalia Gold" />
            <TextField label="Nickname" value={nickname} onChange={setNickname} maxLength={40} info="What you call it, like Travel card. You can say this name in the chat." />
            <Select label="Network" value={network} onChange={setNetwork} options={NETWORKS.map(([value, label]) => ({ value, label }))} />
          </div>
          <Part icon="event_repeat" title="Billing">
            <div className="fields3">
              <TextField label="Statement day" value={day} onChange={setDay} inputMode="numeric" info="The day of the month your statement is made, like 17." />
              <TextField label="Due, days after" value={due} onChange={setDue} inputMode="numeric" />
              {kind === "credit" && <TextField label="Credit limit" value={limit} onChange={setLimit} inputMode="decimal" />}
              {kind === "credit" && <TextField label="Interest, % a month" value={interest} onChange={setInterest} inputMode="decimal" placeholder="Look up or type" />}
              <TextField label="Annual fee" value={fee} onChange={setFee} inputMode="decimal" />
            </div>
            {!terms ? (
              <Band
                icon="travel_explore"
                title="Not sure of the interest and fee?"
                action={
                  <Button variant="tonal" onClick={() => void look()} disabled={looking || !bank.trim() || !name.trim()} icon={looking && <Spinner size={18} label="Looking" />}>
                    {looking ? "Looking" : "Look them up"}
                  </Button>
                }
              >
                I can look up {name || "the card"}'s usual terms online.
              </Band>
            ) : terms.found ? (
              <div className="sugg">
                <div className="sugg-h">
                  <span className="ms" aria-hidden="true">
                    travel_explore
                  </span>
                  {name}'s usual terms
                </div>
                <Stats
                  look="plain"
                  className="sugg-s"
                  items={[
                    ...(terms.interest !== null ? [{ label: "Interest", value: `${terms.interest}% a month` }] : []),
                    ...(terms.annualFee !== null ? [{ label: "Annual fee", value: money(terms.annualFee) }] : []),
                    ...(terms.dueDays !== null ? [{ label: "Due", value: `${terms.dueDays} days after` }] : []),
                    ...(terms.lateFee ? [{ label: "Late fee", value: terms.lateFee }] : []),
                  ]}
                />
                <div className="row">
                  <p>
                    {terms.source && "From "}
                    {terms.link && (
                      <>
                        <a href={terms.link} target="_blank" rel="noreferrer">
                          {cardOnPage(terms.link) || terms.source}
                        </a>
                        {" on "}
                      </>
                    )}
                    {terms.source && `${terms.source}, just now. `}
                    Your own statement has the terms that apply to you.
                  </p>
                  <Button variant="tonal" onClick={fill} icon={<Icon>done</Icon>}>
                    Fill these in
                  </Button>
                </div>
              </div>
            ) : (
              <Band
                icon="search_off"
                title={`I couldn't find ${name}'s terms`}
                action={
                  <>
                    <Button variant="text" onClick={() => setTerms(null)}>
                      Try again
                    </Button>
                    {!statement && (
                      <Button variant="tonal" onClick={onUpload}>
                        Upload a statement
                      </Button>
                    )}
                  </>
                }
              >
                {!statement ? "Upload your statement instead. It never leaves this tab." : "Your statement lists the interest, fees and due days."}
              </Band>
            )}
          </Part>
          <Part icon="flag" title="Where It Stands Today" hint="From your last statement">
            <div className="fields2">
              <TextField label="Last statement balance" value={balance} onChange={setBalance} inputMode="decimal" info="The Closing Balance, or Total Amount Due, printed on your last statement." />
              <TextField label="Last statement was on" type="date" value={shownOn} onChange={setOn} max={todayISO()} />
              <TextField
                label="Paid since that statement"
                value={paid}
                onChange={setPaid}
                inputMode="decimal"
                info="Payments made after the statement date. Leave out the New Credits printed on the statement: its closing balance already counts them."
              />
              <TextField
                label="Spent since that statement"
                value={before}
                onChange={setBefore}
                inputMode="decimal"
                info="Spends after the statement that you won't tell me about. Spends you do tell me are added on top."
              />
            </div>
            {(num(paid) ?? 0) > (num(balance) ?? 0) && (
              <p className="help">
                That is more than the statement, so I'll take the extra off what you have spent since. If it is the New Credits printed on the statement, enter 0 instead: the closing balance already
                counts them.
              </p>
            )}
          </Part>
          {spends > 0 && (
            <Band
              icon="receipt_long"
              tone="note"
              title={`Bring in its ${spends} spend${spends === 1 ? "" : "s"} too?`}
              action={<Switch aria-label="Bring in the statement's spends after saving" checked={withSpends} onChange={(e) => setWithSpends(e.currentTarget.checked)} />}
            >
              After saving, I'll open the Expenses import with them ready for you to check.
            </Band>
          )}
        </>
      )}
      {confirming}
    </Dialog>
  );
}
