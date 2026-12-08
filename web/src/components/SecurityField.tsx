import { useState } from "react";

import type { Field } from "../lib/api";
import { useHouses, useSecuritySearch, type Found, type Searchable } from "../lib/search";
import { Select, TextField } from "../design-system/Fields";
import { Middle } from "../design-system/Middle";

const LIST: Record<Searchable, string> = { fund: "AMFI's list", stock: "the exchanges' list", bond: "the exchanges' list" };

/** The section field a security is named by, and the kind of security its rows hold. */
export const SEARCHED: Record<string, [string, Searchable]> = { funds: ["scheme", "fund"], stocks: ["symbol", "stock"], bonds: ["symbol", "bond"] };

/**
 * Names a security by searching for it, so a row added by hand carries the ISIN it is priced by.
 * Typed text that matches nothing is kept as typed.
 */
export default function SecurityField({
  kind,
  field,
  value,
  onChange,
  matched: initial,
  onPick,
}: {
  kind: Searchable;
  field: Field;
  value: string;
  onChange: (v: string) => void;
  matched: boolean;
  onPick: (f: Found) => void;
}) {
  const houses = useHouses();
  const [house, setHouse] = useState("");
  // The text a pick wrote; the list stays shut until the name is typed over.
  const [matched, setMatched] = useState<string | null>(initial ? value : null);
  const query = value.trim();
  const searching = value !== matched && (query.length >= 2 || !!house);
  const { results, error } = useSecuritySearch(kind, searching ? query : "", house);
  const label = field.required ? `${field.label}*` : field.label;

  return (
    <div className="secfield">
      <div className={`secfield-f${kind === "fund" && houses.length > 0 ? " two" : ""}`}>
        {kind === "fund" && houses.length > 0 && (
          <Select label="Fund house" value={house} onChange={setHouse} options={[{ value: "", label: "Any fund house" }, ...houses.map((h) => ({ value: h, label: h }))]} />
        )}
        <TextField label={label} value={value} onChange={onChange} required={field.required} placeholder={kind === "fund" ? "Search by name" : "Search by symbol or name"} autocomplete="off" />
      </div>
      {error && <p className="error">{error}</p>}
      {searching && results && results.length > 0 && (
        <ul className="seclist" role="listbox" aria-label={`Matches for ${field.label}`}>
          {results.slice(0, 50).map((f) => (
            <li key={f.isin}>
              <button
                type="button"
                role="option"
                aria-selected={false}
                onClick={() => {
                  const name = kind === "fund" ? f.name : f.symbol || f.bseCode || f.name;
                  setMatched(name);
                  onPick(f);
                }}
              >
                <Middle text={f.name} />
                <span className="sm">{[kind === "fund" ? "" : f.symbol || f.bseCode, f.isin].filter(Boolean).join(" · ")}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {value === matched && (
        <p className="help secok">
          <span className="ms" aria-hidden="true">
            check_circle
          </span>
          Found in {LIST[kind]}, so I can price it.
        </p>
      )}
      {searching && results?.length === 0 && query.length >= 2 && <p className="help">Not in {LIST[kind]}, so this row stays unpriced until it has an ISIN.</p>}
    </div>
  );
}
