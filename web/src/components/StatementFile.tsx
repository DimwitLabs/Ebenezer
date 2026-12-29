import { Button, Icon } from "@dimwitlabs/youdimwit";
import { useEffect, useRef, useState, type ReactNode } from "react";

import type { Page } from "../lib/cas";
import { DropZone } from "../design-system/DropZone";
import { TextField } from "../design-system/Fields";

interface Props {
  file: File | null;
  onFile: (f: File) => void;
  /** Called with the opened PDF's pages; the zone stays busy until it settles, and what it throws is reported through onError. */
  onPages: (pages: Page[], file: File) => void | Promise<void>;
  onError: (message: string | null) => void;
  hint: ReactNode;
  busy?: boolean;
}

export default function StatementFile({ file, onFile, onPages, onError, hint, busy }: Props) {
  const [password, setPassword] = useState("");
  const [needsPassword, setNeedsPassword] = useState(false);
  const [reading, setReading] = useState(false);
  // A read that was overtaken by another file, by going back, or by closing must not report.
  const reads = useRef(0);
  useEffect(() => {
    if (!file) reads.current++;
  }, [file]);
  useEffect(() => () => void reads.current++, []);

  const open = async (f: File, pw?: string) => {
    const n = ++reads.current;
    setReading(true);
    onError(null);
    try {
      const { readPages } = await import("../lib/pdf");
      const pages = await readPages(await f.arrayBuffer(), pw);
      if (n !== reads.current) return;
      setNeedsPassword(false);
      setPassword("");
      await onPages(pages, f);
    } catch (e) {
      if (n !== reads.current) return;
      const err = e as { name?: string; wrong?: boolean; message: string };
      if (err.name === "PasswordNeeded") {
        setNeedsPassword(true);
        if (err.wrong) onError(err.message);
      } else {
        onError(err.message);
      }
    } finally {
      if (n === reads.current) setReading(false);
    }
  };

  return (
    <>
      <DropZone
        icon="picture_as_pdf"
        title={file ? file.name : "Drop the PDF here or choose it"}
        hint={hint}
        accept="application/pdf"
        busy={reading || busy}
        onFile={(f) => {
          onFile(f);
          setNeedsPassword(false);
          void open(f);
        }}
      />
      {needsPassword && file && (
        <form
          className="pwrow"
          onSubmit={(e) => {
            e.preventDefault();
            void open(file, password);
          }}
        >
          <TextField label="Statement password" type="password" value={password} onChange={setPassword} autoFocus autoComplete="off" />
          <Button variant="tonal" type="submit" disabled={!password || reading} icon={<Icon>lock_open</Icon>}>
            Open
          </Button>
        </form>
      )}
    </>
  );
}
