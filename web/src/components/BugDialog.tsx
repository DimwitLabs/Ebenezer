import { Icon } from "@dimwitlabs/youdimwit";
import { useState } from "react";
import { useLocation } from "react-router-dom";

import Dialog from "../design-system/Dialog";
import { SwitchRow, TextField } from "../design-system/Fields";
import LinkButton from "../design-system/LinkButton";

const ISSUES = "https://github.com/DimwitLabs/Ebenezer/issues/new";
const MAILBOX = "chief@dimwit.me";

const PAGES: [RegExp, string][] = [
  [/\/expenses\/cards$/, "Credit Cards"],
  [/\/expenses$/, "Expenses"],
  [/\/portfolio$/, "Portfolio"],
  [/\/news$/, "News"],
  [/\/ask$/, "Ask"],
  [/\/data$/, "Data"],
  [/\/settings$/, "Settings"],
  [/^\/admin\/export$/, "Export"],
  [/^\/admin$/, "Account"],
  [/^\/health$/, "Health"],
  [/^\/p\/[^/]+\/?$/, "Today"],
];

function browser(): string {
  const ua = navigator.userAgent;
  const name = ua.match(/(Edg|Firefox|Chrome|Version)\/(\d+)/);
  const label = !name ? "A browser" : name[1] === "Edg" ? `Edge ${name[2]}` : name[1] === "Version" ? `Safari ${name[2]}` : `${name[1]} ${name[2]}`;
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${label} on ${os}` : label;
}

export default function BugDialog({ onClose }: { onClose: () => void }) {
  const { pathname } = useLocation();
  const [what, setWhat] = useState("");
  const [details, setDetails] = useState(true);
  const page = PAGES.find(([re]) => re.test(pathname))?.[1] ?? "Ebenezer";
  const facts = `Version ${__VERSION__}, the ${page} page, ${browser()}.`;
  const body = details ? `${what.trim()}\n\n---\n${facts}` : what.trim();
  const title = what.trim().split("\n")[0].slice(0, 80);
  const off = !what.trim();
  const issue = `${ISSUES}?${new URLSearchParams({ title, body })}`;
  const mail = `mailto:${MAILBOX}?subject=${encodeURIComponent(`Ebenezer: ${title}`)}&body=${encodeURIComponent(body)}`;

  return (
    <Dialog
      title="Report a bug"
      icon="bug_report"
      narrow
      onClose={onClose}
      footer={
        <>
          <LinkButton variant="text" href={mail} disabled={off} onClick={onClose} icon={<Icon>mail</Icon>}>
            Email it
          </LinkButton>
          <LinkButton href={issue} target="_blank" disabled={off} onClick={onClose} icon={<Icon>open_in_new</Icon>}>
            Open an issue
          </LinkButton>
        </>
      }
    >
      <TextField type="textarea" rows={5} label="What happened?" value={what} onChange={setWhat} placeholder="What you did, what you expected, and what you got instead" autoFocus />
      <SwitchRow checked={details} onChange={setDetails} title="Add details about this Ebenezer" detail={`${facts} No names, amounts or holdings.`} />
    </Dialog>
  );
}
