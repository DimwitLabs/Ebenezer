import type { AILevel } from "../lib/api";
import { Badge } from "../design-system/Badge";
import { Band } from "../design-system/Band";
import { Details } from "../design-system/Details";
import { Label } from "../design-system/Fields";
import { Segmented } from "../design-system/Segmented";

const LEVELS: [AILevel, string, string][] = [
  ["none", "cloud_off", "No AI"],
  ["ask", "forum", "Only When I Ask"],
  ["all", "auto_awesome", "Everywhere"],
];

const GETS: Record<AILevel, [string, string, string]> = {
  none: ["cloud_off", "The AI Gets Nothing", "No key is used, even if one is set. Everything I say comes from fixed rules."],
  ask: [
    "masks",
    "The AI Gets What You Type, And Disguises",
    "Your chat messages, made-up rows for imports, and news headlines with company names. To answer in Ask it reads your ledger for that one question.",
  ],
  all: [
    "visibility",
    "The AI Also Gets Your Holdings And Figures",
    "Everything in Only When I Ask, plus your ledger each time I write a note or the news read. You can always check what was sent: every note has What Ebenezer Sees.",
  ],
};

const VOICE: Record<AILevel, [string, string, string]> = {
  none: ["volume_off", "No Voice Is Used", "I speak plainly, from fixed rules. Pick another level to choose how I sound."],
  ask: ["forum", "This Voice Is Used In Chats Only", "My answers in Ask and Expenses, and the reasons I give for news. My notes stay plain."],
  all: ["campaign", "This Voice Is Used Everywhere I Speak", "My notes, the report, the news reasons and my answers."],
};

// What each part of the app does at a level, in the order none, ask, all; null means that part is switched off.
const RULES = "Written from fixed rules";
const DOES: [string, string, [string, string | null], [string, string | null], [string, string | null]][] = [
  ["edit_note", "Notes", [RULES, "No AI"], [RULES, "No AI"], ["Written by the AI, in the voice you choose", "AI"]],
  ["forum", "Ask", ["Off", null], ["Answers from your ledger", "AI"], ["Answers from your ledger", "AI"]],
  ["receipt_long", "Expenses", ["Chat off, the form still works", null], ["Tell me a spend in the chat", "AI"], ["Tell me a spend in the chat", "AI"]],
  ["table", "Data", ["Tidy and Tell me off, you fix rows yourself", null], ["Tidies imports from made-up rows", "AI"], ["Tidies imports from made-up rows", "AI"]],
  ["description", "Statements", ["Built-in readers only", null], ["Learns new ones from disguised lines", "AI"], ["Learns new ones from disguised lines", "AI"]],
  ["newspaper", "News", ["Not judged, every story is shown", null], ["Judged from headlines", "AI"], ["Judged from headlines, with a written read", "AI"]],
  ["credit_card", "Cards", ["Terms lookup off", null], ["Looks up a card's terms", "AI"], ["Looks up a card's terms", "AI"]],
];

const column = (level: AILevel) => (level === "none" ? 2 : level === "ask" ? 3 : 4);

const ORDER: AILevel[] = ["none", "ask", "all"];
export const levelName = (level: AILevel) => LEVELS.find(([k]) => k === level)![2];
/** Whether `a` keeps more from the model than `b` does. */
export const morePrivate = (a: AILevel, b: AILevel) => ORDER.indexOf(a) < ORDER.indexOf(b);

export function LevelButtons({ value, onChange }: { value: AILevel; onChange: (level: AILevel) => void }) {
  return (
    <div className="ailevel">
      <Label text="How Much AI" />
      <Segmented
        label="How much AI"
        className="tones"
        value={value}
        onChange={onChange}
        options={LEVELS.map(([k, i, t]) => [
          k,
          <>
            <span className="ms" aria-hidden="true">
              {i}
            </span>
            <span>{t}</span>
          </>,
        ])}
      />
    </div>
  );
}

export function LevelPicker({ value, onChange }: { value: AILevel; onChange: (level: AILevel) => void }) {
  const [icon, title, text] = GETS[value];
  return (
    <>
      <LevelButtons value={value} onChange={onChange} />
      <Band icon={icon} title={title} tone={value === "all" ? "note" : "plain"}>
        {text}
      </Band>
    </>
  );
}

export function LevelFeatures({ level }: { level: AILevel }) {
  const rows = DOES.map((d) => [d[0], d[1], ...d[column(level)]] as [string, string, string, string | null]);
  const ai = rows.filter((r) => r[3] === "AI").length;
  return (
    <Details icon="checklist" title="What Each Part Of The App Does" summary={ai === 0 ? "Nothing uses the AI" : `${ai} of ${rows.length} use the AI`}>
      <div className="does">
        {rows.map(([icon, name, said, badge]) => (
          <div className={badge === null ? "off" : undefined} key={name}>
            <span className="ms" aria-hidden="true">
              {icon}
            </span>
            <b>{name}</b>
            <span>{said}</span>
            <Badge tone={badge === "AI" ? "ok" : badge ? "new" : undefined}>{badge ?? "Off"}</Badge>
          </div>
        ))}
      </div>
    </Details>
  );
}

export function VoiceUse({ level }: { level: AILevel }) {
  const [icon, title, text] = VOICE[level];
  return (
    <Band icon={icon} title={title}>
      {text}
    </Band>
  );
}
