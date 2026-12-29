import { Button, Icon, IconButton } from "@dimwitlabs/youdimwit";
import { useState } from "react";

import { Badge } from "../../design-system/Badge";
import { ToggleChips } from "../../design-system/Chips";
import { useConfirm } from "../../design-system/Confirm";
import Dialog from "../../design-system/Dialog";
import { DialogActions } from "../../design-system/DialogActions";
import { SwitchRow, TextField } from "../../design-system/Fields";
import Fold from "../../design-system/Fold";
import { Group } from "../../design-system/Group";
import { useSnack } from "../../design-system/Snack";
import { del, post, put, type ApiAccess, type ApiToken, type NewApiToken, type Portfolio } from "../../lib/api";
import { plural } from "../../lib/format";
import { useLoad } from "../../lib/hooks";
import { useSession } from "../../lib/session";
import { todayISO } from "../../lib/spends";
import { scopeLine } from "./tokens";
import LinkButton from "../../design-system/LinkButton";

const REFERENCE = "https://ebenezer.dimwit.me/docs/reference/api";

const ENDPOINTS: [string, string][] = [
  ["", "The portfolios this token can read"],
  ["/{slug}/summary", "Net worth, invested, gain, XIRR, what you owe"],
  ["/{slug}/holdings", "Every holding with value, cost and return"],
  ["/{slug}/expenses?month={month}", "Spends by category, and cards"],
  ["/{slug}/news?verdict=signal", "Judged news"],
  ["/{slug}/note", "Ebenezer's note, as text"],
];

function TurnOn({ onAnswer }: { onAnswer: (yes: boolean) => void }) {
  return (
    <Dialog
      title="Turn On API Access?"
      icon="warning"
      tone="error"
      small
      onClose={() => onAnswer(false)}
      footer={<DialogActions onCancel={() => onAnswer(false)} cancel="Keep it off" label="Turn on" danger onClick={() => onAnswer(true)} />}
    >
      <p className="confirm-m">Anyone holding a token can read your net worth, holdings and spends without signing in.</p>
      <p className="confirm-m">A token only reads, only the portfolios you pick, and I show it once. Keep it out of shared scripts and repositories, and revoke it the moment it leaks.</p>
    </Dialog>
  );
}

function NewToken({ portfolios, onMade, onClose }: { portfolios: Portfolio[]; onMade: () => void; onClose: () => void }) {
  const say = useSnack();
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>(portfolios.length === 1 ? [portfolios[0].id] : []);
  const [expires, setExpires] = useState("");
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<NewApiToken | null>(null);

  const make = async () => {
    if (!name.trim()) return say("Give the token a name", true);
    if (!picked.length) return say("Pick at least one portfolio it may read", true);
    setBusy(true);
    try {
      setMade(await post<NewApiToken>("/me/api/tokens", { name: name.trim(), portfolios: picked, expires }));
      onMade();
    } catch (e) {
      say((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(made!.token);
      say("Token copied");
    } catch {
      say("I couldn't copy it; select it and copy by hand", true);
    }
  };

  if (made)
    return (
      <Dialog title={made.name} icon="key" narrow onClose={onClose} footer={<DialogActions label="Done" onClick={onClose} />}>
        <p className="confirm-m">Copy this token now. I keep only a fingerprint of it, so I can't show it again.</p>
        <div className="tokshow">
          <code>{made.token}</code>
          <IconButton onClick={() => void copy()} aria-label="Copy the token" title="Copy" icon={<Icon>content_copy</Icon>} />
        </div>
        <p className="help">Send it as the header Authorization: Bearer, followed by the token.</p>
      </Dialog>
    );
  return (
    <Dialog title="New Token" icon="key" narrow onClose={onClose} footer={<DialogActions onCancel={onClose} label="Make token" busy={busy} onClick={() => void make()} />}>
      <TextField label="Name" value={name} onChange={setName} maxLength={80} info="Where it will be used, such as a dashboard or a phone shortcut." autoFocus />
      <Group label="May read">
        <ToggleChips
          label="Portfolios this token may read"
          options={portfolios.map((p) => [p.id, p.name])}
          on={(id) => picked.includes(id)}
          onPick={(id) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id])}
        />
      </Group>
      <TextField label="Last day, if it should end" type="date" value={expires} onChange={setExpires} min={todayISO()} info="Leave it empty for a token that works until you revoke it." />
    </Dialog>
  );
}

export default function ApiAccessCard() {
  const [confirm, confirmDialog] = useConfirm();
  const { portfolios } = useSession();
  const say = useSnack();
  const access = useLoad<ApiAccess>("/me/api");
  const [asking, setAsking] = useState(false);
  const [adding, setAdding] = useState(false);
  const on = !!access.data?.enabled;
  const tokens = access.data?.tokens ?? [];

  const set = async (enabled: boolean) => {
    try {
      await put("/me/api", { enabled });
      say(enabled ? "API access is on" : "API access is off; every token is refused");
    } catch (e) {
      say((e as Error).message, true);
    } finally {
      access.reload();
    }
  };
  const revoke = async (t: ApiToken) => {
    if (!(await confirm({ title: `Revoke ${t.name}?`, message: "Whatever uses it stops reading at once. This can't be undone.", action: "Revoke" }))) return;
    try {
      await del(`/me/api/tokens/${t.id}`);
    } catch (e) {
      say((e as Error).message, true);
    } finally {
      access.reload();
    }
  };

  const slug = portfolios[0]?.slug ?? "household";
  const summary = on ? `On · ${plural(tokens.length, "token")}` : "Off · read your figures from your own scripts and dashboards";
  return (
    <Fold id="api" icon="api" title="API Access" summary={access.data ? summary : undefined}>
      <SwitchRow
        // The switch flips itself when touched; a new key puts it back when the warning is turned down.
        key={`${on}-${asking}`}
        checked={on}
        onChange={(v) => (v ? setAsking(true) : void set(false))}
        disabled={!access.data}
        title="Let tokens read my portfolios"
        detail={on ? "Turning this off refuses every token at once." : "Off until you turn it on. While it is off, every token is refused, even ones made earlier."}
      />
      {on && (
        <>
          {tokens.length > 0 && (
            <div className="toks">
              {tokens.map((t) => (
                <div className="tok" key={t.id}>
                  <div>
                    <b>{t.name}</b>
                    <span>{scopeLine(t, portfolios)}</span>
                  </div>
                  <Badge tone="ok">{`ebz_…${t.tail}`}</Badge>
                  <Button variant="text" tone="danger" onClick={() => void revoke(t)} aria-label={`Revoke ${t.name}`}>
                    Revoke
                  </Button>
                </div>
              ))}
            </div>
          )}
          <div className="endpoints">
            {ENDPOINTS.map(([path, what]) => (
              <div key={path}>
                <i>GET</i>
                {`/api/v1/portfolios${path.replace("{slug}", slug).replace("{month}", todayISO().slice(0, 7))}`}
                <em>{what}</em>
              </div>
            ))}
          </div>
          <div className="acts">
            <Button variant="tonal" onClick={() => setAdding(true)} icon={<Icon>add</Icon>}>
              New token
            </Button>
            <LinkButton variant="text" href={REFERENCE} target="_blank" icon={<Icon>description</Icon>}>
              API reference
            </LinkButton>
          </div>
        </>
      )}
      {asking && (
        <TurnOn
          onAnswer={(yes) => {
            setAsking(false);
            if (yes) void set(true);
          }}
        />
      )}
      {adding && <NewToken portfolios={portfolios} onMade={access.reload} onClose={() => setAdding(false)} />}
      {confirmDialog}
    </Fold>
  );
}
