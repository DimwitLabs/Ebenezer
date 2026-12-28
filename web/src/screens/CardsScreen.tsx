import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import Amount from "../design-system/Amount";
import CardDialog from "../components/CardDialog";
import { CardFace } from "../components/CardFace";
import ImportDialog from "../components/ImportDialog";
import PerksDialog from "../components/PerksDialog";
import StatementFile from "../components/StatementFile";
import { Badge } from "../design-system/Badge";
import { Details } from "../design-system/Details";
import Dialog from "../design-system/Dialog";
import { Hero } from "../design-system/Hero";
import { PageHead } from "../design-system/PageHead";
import { Tile } from "../design-system/Tile";
import { useSnack } from "../design-system/Snack";
import Spinner from "../design-system/Spinner";
import { Stats } from "../design-system/Stat";
import { post, type CardState, type Expenses } from "../lib/api";
import { matchCard, readCardStatement, statementWords, type CardStatement } from "../lib/cardStatement";
import { daysTo, money, plainPct, plural, short } from "../lib/format";
import { useLoad } from "../lib/hooks";
import { useGrouped, usePortfolio, useTo } from "../lib/session";
import { dayOf, shortDay, toTime } from "../lib/spends";
import { NoteCard, PhoneTabs } from "./ExpensesScreen";

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

function DueBadge({ c }: { c: CardState }) {
  const owe = c.unpaid;
  const [icon, text] =
    owe > 0 && daysTo(c.due) < 0
      ? ["schedule", `Due ${shortDay(c.due)}, check`]
      : owe > 0
        ? ["event", `Due ${shortDay(c.due)}${c.kind === "charge" ? ", pay in full" : ""}`]
        : ["event", daysTo(c.nextStatement) === 0 ? "Statement today" : `Statement in ${plural(daysTo(c.nextStatement), "day")}`];
  return (
    <Badge icon={icon} className="soon">
      {text}
    </Badge>
  );
}

function CardTile({ c, onSpends, onPaid, onPerks, onEdit }: { c: CardState; onSpends?: () => void; onPaid?: () => void; onPerks?: () => void; onEdit?: () => void }) {
  const owe = c.unpaid;
  const days = daysTo(c.due);
  const charge = c.kind === "charge";
  const width = (v: number) => `${Math.min(100, (Math.max(0, v) / (c.limit ?? 1)) * 100)}%`;
  const when = days < 0 ? `was due ${shortDay(c.due)}` : days === 0 ? "due today" : `due ${shortDay(c.due)}, in ${plural(days, "day")}`;
  const next = daysTo(c.nextStatement);
  const used = c.limit !== null ? `${plainPct(c.owed / c.limit, 0)} of ${short(c.limit)} used` : "No preset limit";
  const facts = [
    { label: "Left to spend", value: c.limit !== null ? short(Math.max(0, c.limit - c.owed)) : "No preset limit" },
    { label: "Statement day", value: ordinal(c.statementDay) },
    { label: "Annual fee", value: c.annualFee !== null ? short(c.annualFee) : "Not set" },
    charge ? { label: "Every bill", value: "Paid in full" } : { label: "Interest a month", value: c.interest !== null ? `${c.interest}%` : "Not set" },
  ];
  return (
    <div className="card cc" id={c.id}>
      <CardFace
        color={c.color}
        bank={c.bank}
        name={c.name}
        nickname={c.nickname}
        network={c.network}
        badge={
          <>
            <DueBadge c={c} />
            {onPerks && (
              <md-icon-button aria-label={`${c.name}'s perks`} title="Perks" onClick={onPerks}>
                <md-icon>percent_discount</md-icon>
              </md-icon-button>
            )}
            {onSpends && (
              <md-icon-button aria-label={`${c.name}'s spends this cycle`} title="See these spends" onClick={onSpends}>
                <md-icon>receipt_long</md-icon>
              </md-icon-button>
            )}
          </>
        }
      />
      {/* The one thing to act on leads; a card with nothing due says so in the same place. */}
      <div className={`cnext${owe > 0 && days < 0 ? " late" : ""}`}>
        {owe > 0 ? (
          <span>
            <b className="num">{money(owe)}</b>
            <small>
              {when}
              {charge && ", in full"}
            </small>
          </span>
        ) : (
          <span>
            <b className="ok">
              <span className="ms" aria-hidden="true">
                check_circle
              </span>
              {c.billed > 0 ? "All paid" : "Nothing due"}
            </b>
            <small>{next === 0 ? "statement today" : `next statement in ${plural(next, "day")}`}</small>
          </span>
        )}
        {owe > 0 && onPaid && (
          <md-filled-tonal-button onClick={onPaid}>
            <md-icon slot="icon">task_alt</md-icon>Mark paid
          </md-filled-tonal-button>
        )}
      </div>
      <div className="use">
        <div className={`meter${c.limit === null ? " none" : ""}`} role="img" aria-label={used}>
          {owe > 0 && <i className="prev" style={{ width: width(owe) }} />}
          {c.owed > owe && <i style={{ width: width(c.owed - owe) }} />}
          <i className="rest" />
        </div>
        <div className="lg">{used}</div>
      </div>
      <div className="cfold">
        <Details icon="info" title="Details" summary={`${short(c.cycle)} this cycle`}>
          <Stats look="box" items={facts} />
          {onEdit && (
            <md-outlined-button onClick={onEdit}>
              <md-icon slot="icon">edit</md-icon>Edit this card
            </md-outlined-button>
          )}
        </Details>
      </div>
    </div>
  );
}

function StatementUpload({ onStatement, onClose }: { onStatement: (st: CardStatement, text: string) => void; onClose: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog title="Upload a statement" icon="upload_file" narrow onClose={onClose}>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <StatementFile
        file={file}
        onFile={setFile}
        onError={setError}
        hint="A card's latest statement, locked or not"
        onPages={(pages) => {
          const st = readCardStatement(pages);
          if (!st.on && st.balance === undefined && st.limit === undefined) throw new Error("I couldn't find that statement's date or total. Add the card by hand.");
          onStatement(st, statementWords(pages));
        }}
      />
      <p className="help">The file and its password never leave this tab. It fills the card in for you to check, and can bring in its spends.</p>
    </Dialog>
  );
}

export default function CardsScreen() {
  const p = usePortfolio();
  const [perks, setPerks] = useState<CardState | null>(null);
  const grouped = useGrouped();
  const navigate = useNavigate();
  const to = useTo();
  const say = useSnack();
  const { hash } = useLocation();
  const { data: e, error, setData } = useLoad<Expenses>(`/portfolios/${p.id}/expenses`);
  const [editing, setEditing] = useState<{ card: CardState | null; statement?: CardStatement } | null>(null);
  const [importing, setImporting] = useState<"statement" | "csv" | null>(null);
  const [asking, setAsking] = useState<{ statement: CardStatement; among: CardState[] } | null>(null);

  useEffect(() => {
    if (e && hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [e, hash]);

  if (error)
    return (
      <p className="error" role="alert">
        {error}
      </p>
    );
  if (!e) return <Spinner className="loading" />;

  const owed = e.cards.reduce((t, c) => t + c.owed, 0);
  const billed = e.cards.reduce((t, c) => t + c.unpaid, 0);
  const cycle = e.cards.reduce((t, c) => t + c.cycle, 0);
  const credit = e.cards.filter((c) => c.limit !== null);
  const left = credit.reduce((t, c) => t + (c.limit ?? 0) - c.owed, 0);
  const next = e.cards.filter((c) => c.unpaid > 0).sort((a, b) => toTime(a.due) - toTime(b.due))[0];

  const paid = async (c: CardState) => {
    try {
      setData(await post<Expenses>(`/portfolios/${p.id}/cards/${c.id}/paid`));
      say(`${c.name}'s ${money(c.unpaid)} marked paid`);
    } catch (err) {
      say((err as Error).message, true);
    }
  };

  const fill = (card: CardState | null, st: CardStatement) => {
    // An older statement's figures would wind the card back, so only its spends are kept.
    const older = !!card && !!st.on && st.on < card.statementOn.slice(0, 10);
    setAsking(null);
    setEditing({ card, statement: older ? { spends: st.spends } : st });
    say(
      older
        ? "That statement is older than this card's, so I kept the card's figures."
        : card
          ? `Filled in ${card.nickname || card.name} from your statement. Check the figures.`
          : "Filled in from your statement. Check the figures.",
    );
  };

  const fromStatement = (st: CardStatement, text: string) => {
    setImporting(null);
    const { card, among } = matchCard(st, text, e.cards);
    if (among.length > 0) setAsking({ statement: st, among });
    else fill(card, st);
  };

  return (
    <>
      <PageHead className="exhead" title="Credit Cards" status={grouped ? "Everyone's cards together. Change them in your own portfolio." : "Statements, dues and what each card has spent"}>
        {!grouped && (
          <>
            <md-outlined-button onClick={() => setImporting("statement")}>
              <md-icon slot="icon">upload_file</md-icon>
              Upload a statement
            </md-outlined-button>
            <md-outlined-button onClick={() => setImporting("csv")}>
              <md-icon slot="icon">move_to_inbox</md-icon>
              Import
            </md-outlined-button>
            <md-filled-tonal-button onClick={() => setEditing({ card: null })}>
              <md-icon slot="icon">add_card</md-icon>
              Add a card
            </md-filled-tonal-button>
          </>
        )}
      </PageHead>
      <PhoneTabs show="cards" onShow={(s) => s !== "cards" && navigate(to("/expenses"), { state: { show: s } })} />
      <div className="grid top2">
        <Hero
          icon="credit_card"
          title="Owed on cards"
          meta={`${e.cards.length} ${e.cards.length === 1 ? "card" : "cards"} · counted in what you owe`}
          value={<Amount n={owed} />}
          pill={next && { icon: "event", bad: daysTo(next.due) < 0, text: `${money(next.unpaid)} ${daysTo(next.due) < 0 ? "was due" : "due by"} ${shortDay(next.due)}` }}
          stats={[
            { label: "Billed, not paid yet", value: <Amount n={billed} /> },
            { label: "This cycle so far", value: <Amount n={cycle} /> },
            { label: "Limit left", value: credit.length ? <Amount n={left} /> : "—" },
          ]}
          foot="I only keep count; paying the card is up to you. Mark a bill paid once you have."
        />
        <NoteCard
          note={e.cardNote}
          meta={e.cards.length ? `${e.cards.length} ${e.cards.length === 1 ? "card" : "cards"}` : "No cards yet"}
          onLine={(t) =>
            t.startsWith("card:")
              ? document.getElementById(t.slice(5))?.scrollIntoView({ behavior: "smooth", block: "center" })
              : navigate(to(t === "chat" ? "/expenses" : `/${t}`), t === "chat" ? { state: { show: "chat" } } : undefined)
          }
        />
      </div>
      <div className="cards">
        {e.cards.map((c) => (
          <CardTile
            key={c.id}
            c={c}
            onSpends={
              e.spends.some((s) => s.paidWith === `card:${c.id}` && dayOf(s.day) > dayOf(c.lastStatement))
                ? () => navigate(to("/expenses"), { state: { show: "led", filter: { kind: "method", key: `card:${c.id}`, after: dayOf(c.lastStatement) } } })
                : undefined
            }
            onPaid={grouped ? undefined : () => void paid(c)}
            onPerks={grouped ? undefined : () => setPerks(c)}
            onEdit={grouped ? undefined : () => setEditing({ card: c })}
          />
        ))}
        {!grouped && <Tile add icon="add_card" title="Add a card" hint="Its statements and dues, counted from here on" onClick={() => setEditing({ card: null })} />}
      </div>
      {perks && <PerksDialog card={perks} onClose={() => setPerks(null)} />}
      {importing === "statement" && <StatementUpload onStatement={fromStatement} onClose={() => setImporting(null)} />}
      {asking && (
        <Dialog title="Which Card Is This Statement For?" icon="credit_card" narrow onClose={() => setAsking(null)}>
          <p className="help">
            {asking.statement.name
              ? `It reads as ${asking.statement.bank} ${asking.statement.name}, which I can't tell apart from your cards.`
              : "The statement doesn't say which of your cards it is for."}
          </p>
          <div className="pick">
            {asking.among.map((c) => (
              <Tile key={c.id} icon="credit_card" title={c.nickname || c.name} hint={`${c.bank} ${c.name}`} onClick={() => fill(c, asking.statement)} />
            ))}
            <Tile icon="add_card" title="A new card" hint="Add it from this statement" onClick={() => fill(null, asking.statement)} />
          </div>
        </Dialog>
      )}
      {importing === "csv" && <ImportDialog target={{ kind: "cards", onSaved: setData }} onClose={() => setImporting(null)} onDone={() => setImporting(null)} />}
      {editing && (
        <CardDialog
          card={editing.card}
          statement={editing.statement}
          onUpload={() => {
            setEditing(null);
            setImporting("statement");
          }}
          onClose={() => setEditing(null)}
          onSaved={setData}
        />
      )}
    </>
  );
}
