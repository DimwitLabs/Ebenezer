import { useState } from "react";

import type { Personality, Tone, Voice } from "../lib/api";
import { TextField } from "../design-system/Fields";
import { Segmented } from "../design-system/Segmented";
import { Group } from "../design-system/Group";
import { Tile } from "../design-system/Tile";

const PERSONALITIES: [Personality, string, string, string][] = [
  ["accountant", "calculate", "Sceptical accountant", "Questions every number"],
  ["coach", "self_improvement", "Patient coach", "Keeps the long run in view"],
  ["plain", "table_rows", "Plain ledger", "Figures only, no opinions"],
  ["custom", "edit_note", "Your own", "Describe the voice yourself"],
];

const TONES: [Tone, string, string][] = [
  ["dry", "Dry", "sentiment_neutral"],
  ["warm", "Warm", "sunny"],
  ["blunt", "Blunt", "bolt"],
  ["playful", "Playful", "celebration"],
];

const PLAIN = "Funds: 11.4% this year. Nifty 50: 13.5%.";

// One made-up fact said every way, so the choice is heard rather than described.
const SAMPLES: Record<Exclude<Personality, "custom">, Record<Tone, string>> = {
  accountant: {
    dry: "Your funds made 11.4% this year against the Nifty's 13.5%. You're paying fees to trail an index.",
    warm: "Your funds made a decent 11.4% this year, though the Nifty did 13.5%. Worth a look at what the fees buy you.",
    blunt: "Your funds lost to the Nifty by 2.1 points. You're paying for that.",
    playful: "Your funds ran 11.4% this year. The Nifty ran 13.5% and charged nothing for the privilege.",
  },
  coach: {
    dry: "Funds 11.4%, Nifty 13.5% this year. One year is short; watch the next few.",
    warm: "11.4% is a good year, even if the Nifty did a little better. Stay the course and look again next year.",
    blunt: "You're 2.1 points behind the Nifty. Not a crisis; keep going and check again next year.",
    playful: "The Nifty pipped your funds this year, 13.5% to 11.4%. It's a marathon, not a sprint.",
  },
  plain: { dry: PLAIN, warm: PLAIN, blunt: PLAIN, playful: PLAIN },
};

const preset = (t: string): t is Tone => TONES.some(([k]) => k === t);
const a = (t: string) => `${/^[aeiou]/.test(t) ? "an" : "a"} ${t}`;
const custom = (tone: string) => (tone ? `I'll take on the voice you describe, in ${a(tone)} tone.` : "I'll take on the voice you describe, in whatever tone you name.");
const own = (tone: string) => (tone ? `I'll say it in ${a(tone)} tone once I have your figures to talk about.` : "Name the tone in one word and I'll use it everywhere I speak.");
const ALL = [...new Set([...Object.values(SAMPLES).flatMap((t) => Object.values(t)), ...TONES.map(([t]) => custom(t))])];

type Picked = Pick<Voice, "personality" | "custom" | "tone">;

/** `about` names what the voice will speak in, so the caption stays true when the notes are written from fixed rules. */
export default function VoicePicker({ value, onChange, about = "notes" }: { value: Picked; onChange: (v: Picked) => void; about?: "notes" | "answers" }) {
  const [typed, setTyped] = useState(preset(value.tone) ? "" : value.tone);
  const [picked, setPicked] = useState(false);
  const mine = !preset(value.tone);
  const sample = value.personality === "custom" ? custom(value.tone) : preset(value.tone) ? SAMPLES[value.personality][value.tone] : own(value.tone);
  const lines = ALL.includes(sample) ? ALL : [...ALL, sample];
  return (
    <div className="voice">
      <div className="pick voices" role="radiogroup" aria-label="Personality">
        {PERSONALITIES.map(([key, icon, title, hint]) => (
          <Tile key={key} icon={icon} title={title} hint={hint} pressed={value.personality === key} onClick={() => onChange({ ...value, personality: key })} />
        ))}
      </div>
      {value.personality === "custom" && (
        <TextField
          type="textarea"
          rows={3}
          label="The voice you want"
          value={value.custom}
          onChange={(custom) => onChange({ ...value, custom })}
          maxLength={600}
          placeholder="e.g. A retired bank manager from Pune who has seen three crashes and trusts none of the fund houses."
        />
      )}
      <Group label="Tone">
        <Segmented
          label="Tone"
          className="tones"
          value={mine ? "own" : (value.tone as Tone)}
          options={[...TONES, ["own", "Your own", "edit"] as const].map(([k, l, icon]) => [
            k,
            <>
              <span className="ms" aria-hidden="true">
                {icon}
              </span>
              <span>{l}</span>
            </>,
          ])}
          onChange={(k) => (setPicked(k === "own"), onChange({ ...value, tone: k === "own" ? typed : k }))}
        />
      </Group>
      {mine && (
        <TextField
          label="Your tone, in one word"
          value={typed}
          autoFocus={picked}
          placeholder="e.g. sardonic"
          onChange={(v) => {
            const w = v
              .toLowerCase()
              .replace(/[^a-z-]/g, "")
              .slice(0, 20);
            setTyped(w);
            onChange({ ...value, tone: w });
          }}
        />
      )}
      <div className="voiceprev">
        <span className="h">
          <img src="/favicon.svg" alt="" />
          How I'd put it
        </span>
        {/* Every line sits in one grid cell, so the box is as tall as the longest and never jumps or gapes between picks. */}
        <div className="lines">
          {lines.map((line) => (
            <p key={line} aria-hidden={line !== sample} className={line === sample ? "on" : undefined}>
              {line}
            </p>
          ))}
        </div>
        <span className="s">An example line. My {about} will be about your own money.</span>
      </div>
    </div>
  );
}
