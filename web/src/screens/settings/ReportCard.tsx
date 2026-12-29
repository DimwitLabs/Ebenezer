import { Button, Icon } from "@dimwitlabs/youdimwit";
import { useState } from "react";
import { Link } from "react-router-dom";

import Dialog from "../../design-system/Dialog";
import { SwitchRow, TextField } from "../../design-system/Fields";
import Fold from "../../design-system/Fold";
import { Adder } from "../../design-system/Adder";
import { RemovableChips } from "../../design-system/Chips";
import { DayPicker } from "../../design-system/DayPicker";
import { FormActions } from "../../design-system/FormActions";
import { Group } from "../../design-system/Group";
import { OrderList, type OrderItem } from "../../design-system/OrderList";
import RunNow, { Status, type useJobs } from "../../components/RunNow";
import { useSnack } from "../../design-system/Snack";
import { patch, reportPreview, type Portfolio } from "../../lib/api";
import { zoneLabel } from "../../lib/format";
import { usePortfolio, useSession } from "../../lib/session";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const BLOCKS: OrderItem[] = [
  { key: "summary", icon: "account_balance", title: "Summary", detail: "Net worth and XIRR" },
  { key: "note", icon: "sticky_note_2", title: "Ebenezer's Note", detail: "My note from Today" },
  { key: "sections", icon: "table_rows", title: "Sections", detail: "Value and gain of each" },
  { key: "movers", icon: "trending_up", title: "Movers", detail: "The day's best and worst" },
  { key: "read", icon: "auto_awesome", title: "News Summary", detail: "The news in one paragraph" },
  { key: "news", icon: "newspaper", title: "Top Stories", detail: "Stories and why" },
  { key: "spends", icon: "receipt_long", title: "Expense Summary", detail: "The month, by category" },
  { key: "bills", icon: "event", title: "Upcoming Bills", detail: "What is due, and when" },
  { key: "health", icon: "monitor_heart", title: "Source Health", detail: "Only if a source failed" },
];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const toggleDay = (list: string[], d: string) => DAYS.filter((x) => (x === d) !== list.includes(x));
const block = (key: string) => BLOCKS.find((x) => x.key === key)!;

export default function ReportCard({ jobs, smtpReady }: { jobs: ReturnType<typeof useJobs>; smtpReady: boolean }) {
  const p = usePortfolio();
  const { replace, user, timeZone } = useSession();
  const owner = !!user?.isOwner;
  const say = useSnack();
  const [r, setR] = useState(p.settings.report);
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ html: string; subject: string } | null>(null);
  const job = jobs.data?.find((j) => j.name === "report");

  const rest = BLOCKS.filter((x) => !r.sections.includes(x.key));

  // The picked block leaves the gallery, so its neighbour takes the focus and several can be added from the keyboard.
  const pick = (el: HTMLElement, key: string) => {
    ((el.nextElementSibling ?? el.previousElementSibling) as HTMLElement | null)?.focus();
    setR({ ...r, sections: [...r.sections, key] });
  };

  const add = (): boolean => {
    const a = address.trim();
    if (!EMAIL.test(a)) return (say("That doesn't look like an email address", true), false);
    if (r.to.length >= 10 && !r.to.includes(a)) return (say("Ten addresses at most", true), false);
    if (!r.to.includes(a)) setR({ ...r, to: [...r.to, a] });
    setAddress("");
    return true;
  };

  const save = async () => {
    if (r.enabled && r.to.length === 0) return say(owner ? "Add an address to send the report to" : "Ask the owner to add who gets this email", true);
    if (r.enabled && r.days.length === 0) return say("Pick at least one day", true);
    if (r.sections.length === 0) return say("Add at least one block", true);
    setBusy(true);
    try {
      replace(await patch<Portfolio>(`/portfolios/${p.id}`, { settings: { ...p.settings, report: r } }));
      say("Report settings saved");
      jobs.reload();
    } catch (e) {
      say((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  };

  const open = async () => {
    if (r.sections.length === 0) return say("Add at least one block", true);
    try {
      setPreview(await reportPreview(p.id, r.sections));
    } catch (e) {
      say((e as Error).message, true);
    }
  };

  return (
    <Fold id="report" icon="forward_to_inbox" title="Report" summary="The email I send on a schedule">
      <Status job={job} fallback={`A short email with what changed in ${p.name}.`}>
        <RunNow job={job} onDone={jobs.reload} label="Send now" disabled={!smtpReady} />
      </Status>
      {!smtpReady && (
        <p className="help">
          Set up <Link to="/admin#email">email</Link> under Admin to send it.
        </p>
      )}
      <SwitchRow checked={r.enabled} onChange={(v) => setR({ ...r, enabled: v })} title="Email a report on a schedule" detail="Send now works either way." />
      {r.enabled && (
        <div className="under">
          <TextField className="time" label={`Send at, ${zoneLabel(timeZone)}`} type="time" value={r.time} onChange={(v) => setR({ ...r, time: v })} />
          <Group label="Days">
            <DayPicker label="Days" days={DAYS.map((d, i) => [d, d[0], DAY_NAMES[i]])} on={(d) => r.days.includes(d)} onPick={(d) => setR({ ...r, days: toggleDay(r.days, d) })} />
          </Group>
        </div>
      )}
      <Group label="Send to">
        {r.to.length > 0 ? <RemovableChips items={r.to.map((a) => [a, a])} disabled={!owner} onRemove={(a) => setR({ ...r, to: r.to.filter((x) => x !== a) })} /> : <p className="help">Nobody yet.</p>}
        {owner ? (
          <Adder label="Add an address">
            {(close) => (
              <form className="inline-add" onSubmit={(e) => (e.preventDefault(), add() && close())}>
                <TextField className="compact addr" type="email" value={address} onChange={setAddress} placeholder="name@example.com" aria-label="Email address to add" autoFocus />
                <FormActions label="Add" onCancel={close} />
              </form>
            )}
          </Adder>
        ) : (
          <p className="help">Only the admin can change who gets this email.</p>
        )}
      </Group>
      <div className="builder">
        <div>
          <Group label="In the report">
            <p className="help">Drag to set the order. A block with nothing to show is left out.</p>
            {r.sections.length > 0 && (
              <OrderList
                label="Blocks in the report, in order"
                items={r.sections.map(block)}
                onOrder={(sections) => setR({ ...r, sections })}
                onRemove={(k) => setR({ ...r, sections: r.sections.filter((x) => x !== k) })}
              />
            )}
          </Group>
          {rest.length > 0 && (
            <Group label="More blocks">
              <p className="help">Pick one and it joins the end of the report.</p>
              <div className="picks">
                {rest.map((x) => (
                  <button key={x.key} type="button" aria-label={`Add ${x.title}`} onClick={(e) => pick(e.currentTarget, x.key)}>
                    <md-ripple />
                    <md-focus-ring />
                    <span className="ms ord-i" aria-hidden="true">
                      {x.icon}
                    </span>
                    <span className="ord-t">
                      <b>{x.title}</b>
                      <span>{x.detail}</span>
                    </span>
                    <span className="ms" aria-hidden="true">
                      add
                    </span>
                  </button>
                ))}
              </div>
            </Group>
          )}
        </div>
      </div>
      <div className="acts">
        <Button onClick={save} disabled={busy}>
          Save
        </Button>
        <Button variant="text" onClick={open} icon={<Icon>visibility</Icon>}>
          Preview
        </Button>
      </div>
      {preview && (
        <Dialog title="Report preview" icon="mail" onClose={() => setPreview(null)}>
          <p className="subject">
            <span className="faint">Subject</span> {preview.subject}
          </p>
          <iframe className="report-frame" title="Report preview" sandbox="" srcDoc={preview.html} />
        </Dialog>
      )}
    </Fold>
  );
}
