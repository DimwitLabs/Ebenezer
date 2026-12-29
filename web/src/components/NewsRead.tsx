import { Button, Icon } from "@dimwitlabs/youdimwit";
import { useLayoutEffect, useRef, useState } from "react";

import type { NewsDigest } from "../lib/api";
import { boldParts, readWhen } from "../lib/news";
import SeesDialog from "./SeesDialog";

export default function NewsRead({ read }: { read: NewsDigest | null }) {
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const [seeing, setSeeing] = useState(false);
  const body = useRef<HTMLParagraphElement>(null);
  const text = read?.text;
  // shortcut: measured when the text changes, not when the card is resized; watch it with a ResizeObserver if a turned phone ever leaves a long read without its toggle.
  useLayoutEffect(() => {
    const el = body.current;
    if (el && !open) setLong(el.scrollHeight > el.clientHeight + 1);
  }, [text, open]);
  if (!read) return null;
  return (
    <div className="digest">
      <div className="digest-h">
        <img src="/favicon.svg" alt="" />
        <b>Ebenezer's Read</b>
        <button type="button" onClick={() => setSeeing(true)} title="What Ebenezer sees">
          From {read.signal} signal {read.signal === 1 ? "story" : "stories"} · {readWhen(read.generatedAt)}
        </button>
      </div>
      <p ref={body} className={open ? undefined : "fold4"}>
        {boldParts(read.text).map((part, i) => (part.bold ? <b key={i}>{part.text}</b> : part.text))}
      </p>
      {long && (
        <Button variant="text" size="xs" onClick={() => setOpen(!open)} aria-expanded={open} icon={<Icon>{open ? "expand_less" : "expand_more"}</Icon>}>
          {open ? "Less" : "More"}
        </Button>
      )}
      {seeing && <SeesDialog help="The plain text sent to the model to write this read, along with your instructions from Settings." text={read.sees} onClose={() => setSeeing(false)} />}
    </div>
  );
}
