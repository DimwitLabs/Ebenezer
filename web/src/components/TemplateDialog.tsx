import { Button } from "@dimwitlabs/youdimwit";
import { useState } from "react";

import type { Template } from "../lib/api";
import { useSession } from "../lib/session";
import Dialog from "../design-system/Dialog";
import { DialogActions } from "../design-system/DialogActions";
import { Recipe, Step } from "../design-system/Recipe";

// A template is an import written down, so it reads as the import's own steps in order.
export default function TemplateDialog({ template, onClose, onDelete }: { template: Template; onClose: () => void; onDelete: () => void }) {
  const { catalogue } = useSession();
  const { mapping, processed, summary, steps = [], script } = template.payload;
  const fields = template.kind === "expenses" ? catalogue?.expenseFields : template.kind === "cards" ? catalogue?.cardFields : catalogue?.kinds.find((k) => k.key === template.kind)?.fields;
  const label = (key: string) => fields?.find((f) => f.key === key)?.label ?? key;
  const matched = Object.entries(mapping).filter(([, col]) => col);
  const scripted = !processed && !!script;
  const [all, setAll] = useState(false);
  return (
    <Dialog title={template.name} icon="description" onClose={onClose} footer={<DialogActions remove={{ label: "Delete template", onClick: onDelete }} onCancel={onClose} cancel="Close" />}>
      <Recipe>
        <Step n={1} title="Match columns" note={`${matched.length} from your file`}>
          <ul className="pairs">
            {matched.map(([key, col]) => (
              <li key={key}>
                <span className="from">{col}</span>
                <span className="ms" aria-label="becomes">
                  arrow_forward
                </span>
                <span className="to">{label(key)}</span>
              </li>
            ))}
          </ul>
        </Step>
        <Step n={2} title="Tidy up" note={scripted ? summary : undefined}>
          {scripted ? (
            steps.length > 0 && (
              <ul className="tidy-steps flush">
                {steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            )
          ) : (
            <p className="help">Nothing to tidy; the rows came in clean, so it only matches the columns.</p>
          )}
        </Step>
        {scripted && (
          <Step n={3} title="The script behind it" note="Runs in your browser, with no network">
            <div className={`peek${all ? " all" : ""}`}>
              <pre className="tpl-code">{script}</pre>
            </div>
            <Button variant="text" onClick={() => setAll(!all)}>
              {all ? "Show less" : "Show all"}
            </Button>
          </Step>
        )}
      </Recipe>
    </Dialog>
  );
}
