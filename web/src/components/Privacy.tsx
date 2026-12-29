import { Button } from "@dimwitlabs/youdimwit";
import Dialog from "../design-system/Dialog";
import Tip from "../design-system/Tip";
import LinkButton from "../design-system/LinkButton";

const SECURITY = "https://github.com/DimwitLabs/Ebenezer/blob/main/SECURITY.md";

// The promises SECURITY.md makes, one line each; the starred one is about imported files, which the tip spells out.
const KEPT: [string, string, string, string?][] = [
  ["dns", "Your Rows Stay On Your Server", "Everything lives in your own database."],
  ["description", "Statements Never Leave Your Browser", "PDFs are read on this device."],
  [
    "masks",
    "The AI Never Sees Your Files",
    "It gets made-up rows shaped like yours.",
    "This is about files you import. Ask reads your ledger to answer you. So do my notes, if you let the AI write them.",
  ],
  ["wifi_off", "Scripts Run With No Network", "They cannot send your rows anywhere."],
];

export function Kept() {
  return (
    <>
      <div className="kept">
        {KEPT.map(([icon, title, line, limit]) => (
          <div key={title}>
            <span className="ms" aria-hidden="true">
              {icon}
            </span>
            <b>
              {title}
              {limit && (
                <Tip text={limit}>
                  <span className="ast">*</span>
                </Tip>
              )}
            </b>
            <span>{line}</span>
          </div>
        ))}
      </div>
      <p className="cant">
        <span className="ms" aria-hidden="true">
          info
        </span>
        What I can't protect you from: whoever runs this server can read its database. That's why I'm built to be hosted by you.
      </p>
      <p className="cant">
        <span className="ms" aria-hidden="true">
          forum
        </span>
        What the AI does see depends on the level you pick under Settings, from nothing to your ledger. Every note has What Ebenezer Sees, which shows exactly what was sent.
      </p>
    </>
  );
}

export default function PrivacyDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog
      title="How Your Data Is Kept"
      icon="shield_lock"
      narrow
      onClose={onClose}
      footer={
        <>
          <LinkButton variant="text" href={SECURITY} target="_blank">
            Read the security notes
          </LinkButton>
          <Button onClick={onClose}>Done</Button>
        </>
      }
    >
      <Kept />
    </Dialog>
  );
}
