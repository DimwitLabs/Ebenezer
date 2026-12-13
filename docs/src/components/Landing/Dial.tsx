import { Icon } from ".";

const LEVELS = ["No AI", "Only When I Ask", "Everywhere"];

const SENDS = [
  ["Nothing.", " No key is used, even if one is set."],
  ["Only what the job needs.", " What you type in a chat, made-up rows for an import, disguised lines of a statement, and news headlines with company names. Ask reads your ledger to answer that one question."],
  ["All of that, and the ledger", " each time I write a note or the news read."],
];

const DOES: [name: string, fromLevel: number, upToLevel?: number][] = [
  ["Prices, returns and the index", 0],
  ["Imports and the ledger", 0],
  ["Reports and the export", 0],
  ["Notes from my phrasebook", 0, 1],
  ["Ask Me", 1],
  ["The spend chat", 1],
  ["Signal or humbug on the news", 1],
  ["Tidying rows that do not fit", 1],
  ["Looking up a card's terms", 1],
  ["Notes written fresh, in your voice", 2],
];

export default function Dial({ level, onPick }: { level: number; onPick: (level: number) => void }) {
  return (
    <div className="dial">
      <div className="lv" role="group" aria-label="AI level">
        {LEVELS.map((name, i) => (
          <button key={name} type="button" aria-pressed={i === level} onClick={() => onPick(i)}>
            {name}
          </button>
        ))}
      </div>
      <div className="dial-g">
        <div className="sends">
          <h3 className="kick">What Leaves Your Server</h3>
          {SENDS.map(([lead, rest], i) => (
            <p key={lead} className={i === level ? "on" : undefined}>
              <b>{lead}</b>
              {rest}
            </p>
          ))}
          <span className="eyeline">
            <Icon name="visibility" />
            The eye on every note shows the plain text I sent, word for word.
          </span>
        </div>
        <ul className="does" aria-label={`What I do at ${LEVELS[level]}`}>
          {DOES.map(([name, fromLevel, upToLevel = 2]) => {
            const on = level >= fromLevel && level <= upToLevel;
            return (
              <li key={name} className={on ? undefined : "off"}>
                <Icon name={on ? "check_circle" : "block"} />
                {!on && <span className="sr">Not at this level: </span>}
                {name}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
