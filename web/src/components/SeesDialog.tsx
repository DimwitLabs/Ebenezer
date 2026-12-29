import { Button } from "@dimwitlabs/youdimwit";
import { useNavigate } from "react-router-dom";

import { usePortfolio } from "../lib/session";
import Dialog from "../design-system/Dialog";
import { Empty } from "../design-system/Empty";
import Spinner from "../design-system/Spinner";

/** `written` says the model writes this text; when the portfolio's level keeps the model out of it, the dialog says nothing was sent. */
export default function SeesDialog({ help, text, error, written, onClose }: { help: string; text: string | null; error?: string | null; written?: boolean; onClose: () => void }) {
  const p = usePortfolio();
  const navigate = useNavigate();
  if (written && p.settings.ai !== "all") {
    return (
      <Dialog title="What Ebenezer Sees" icon="visibility" narrow onClose={onClose}>
        <Empty icon="cloud_off" title="Nothing Left This Ebenezer" line="I wrote this note myself from fixed rules. No model saw your figures.">
          <Button variant="text" onClick={() => navigate(`/p/${p.slug}/settings#ebenezer`)}>
            Change how much AI I use
          </Button>
        </Empty>
      </Dialog>
    );
  }
  return (
    <Dialog title="What Ebenezer Sees" icon="visibility" onClose={onClose}>
      <p className="help">{help}</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {text === null && !error && <Spinner className="loading" />}
      {text !== null && <pre className="ledger">{text}</pre>}
    </Dialog>
  );
}
