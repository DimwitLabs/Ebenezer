import { useEffect, useState } from "react";

import { post } from "../lib/api";
import { useHouses, useSecuritySearch, words, type Found } from "../lib/search";
import { Select, TextField } from "../design-system/Fields";
import { Middle } from "../design-system/Middle";
import Spinner from "../design-system/Spinner";

const NONE = "";
// A house can list over a thousand schemes; past this many, the search narrows them instead.
const SHOWN = 80;

// A file's fund rarely names its house the way AMFI does ("Mirae" for "Mirae Asset"), so its first word is matched to the start of one.
function guessHouse(name: string, options: Found[], houses: string[]): string {
  if (options[0]?.house) return options[0].house;
  const first = words(name)[0];
  return (first && houses.find((h) => words(h)[0] === first)) || "";
}

function Lookup({ name, options, picked, onPick }: { name: string; options: Found[]; picked: string; onPick: (f: Found | null) => void }) {
  const houses = useHouses();
  const [house, setHouse] = useState(() => guessHouse(name, options, houses));
  const [query, setQuery] = useState("");
  const { results, error } = useSecuritySearch("fund", query, house);

  const wanted = words(query);
  // The closest matches to the file's name always lead, whatever house is picked, so looking further never hides them.
  const closest = options.filter((o) => wanted.every((w) => o.name.toLowerCase().includes(w)));
  const list = [...closest, ...(results ?? []).filter((f) => !options.some((o) => o.isin === f.isin))];

  return (
    <div className="fmfind">
      <div className="fmfind-f">
        {houses.length > 0 && (
          <Select className="compact" aria-label="Fund house" value={house} onChange={setHouse} options={[{ value: "", label: "Any fund house" }, ...houses.map((h) => ({ value: h, label: h }))]} />
        )}
        <TextField className="compact" aria-label="Search funds" value={query} onChange={setQuery} placeholder={house ? `Search ${house}'s funds` : "Search all funds"} />
      </div>
      {error && <p className="error">{error}</p>}
      {house && !results && !error && <Spinner size={24} label="Loading funds" />}
      <ul className="seclist" role="listbox" aria-label={`Schemes for ${name}`}>
        <li>
          <button type="button" role="option" aria-selected={picked === NONE} className="faint" onClick={() => onPick(null)}>
            Leave unpriced
          </button>
        </li>
        {list.slice(0, SHOWN).map((f) => (
          <li key={f.isin}>
            <button type="button" role="option" aria-selected={picked === f.isin} onClick={() => onPick(f)}>
              <Middle text={f.name} />
            </button>
          </li>
        ))}
      </ul>
      {list.length > SHOWN && <p className="help">{`${(list.length - SHOWN).toLocaleString("en-IN")} more; search to narrow them.`}</p>}
      {query && list.length === 0 && results !== null && <p className="help">{house ? `No scheme of ${house} has those words.` : "No fund has all those words."}</p>}
    </div>
  );
}

// Funds are priced by ISIN; a file that names them without one gets each name looked up in AMFI's list, for the person to confirm.
export default function FundMatch({ names, picks, setPicks }: { names: string[]; picks: Record<string, string>; setPicks: (f: (p: Record<string, string>) => Record<string, string>) => void }) {
  const [found, setFound] = useState<Record<string, Found[]> | null>(null);
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = names.join("\u0000");

  useEffect(() => {
    let live = true;
    post<Record<string, Found[]>>("/funds/match", { names })
      .then((r) => {
        if (!live) return;
        setFound(r);
        // Only a lone candidate is taken without asking; plans and options are the person's call.
        setPicks((p) => ({ ...Object.fromEntries(names.filter((n) => r[n]?.length === 1).map((n) => [n, r[n][0].isin])), ...p }));
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
    // The names are the only input; picks are read through the setter.
  }, [key]);

  const nameOf = (n: string) => {
    const isin = picks[n];
    return chosen[isin] ?? found?.[n]?.find((o) => o.isin === isin)?.name ?? isin;
  };

  return (
    <div className="fundmatch well">
      <p className="label">Find each fund</p>
      <p className="help">I price funds by ISIN, and these rows have none. Pick the plan you hold; a fund left unpriced counts at what you put in.</p>
      {error && <p className="error">{error}</p>}
      {!found && !error && <Spinner size={24} label="Looking up funds" />}
      {found && (
        <div className="tw">
          <table className="dt">
            <colgroup>
              <col className="fm-file" />
              <col />
            </colgroup>
            <thead>
              <tr>
                <th className="l">In your file</th>
                <th className="l">In AMFI's list</th>
              </tr>
            </thead>
            <tbody>
              {names.flatMap((n) => {
                const options = found[n] ?? [];
                const picked = picks[n] ?? NONE;
                const lost = options.length === 0 && !picked;
                const shut = open !== n;
                return [
                  <tr key={n} className={shut ? undefined : "fm-open"}>
                    <td className="l">
                      <span className="nm">
                        <Middle text={n} />
                      </span>
                    </td>
                    <td className="l">
                      <button type="button" className={`fmpick${picked ? "" : lost ? " lost" : " none"}`} aria-expanded={!shut} onClick={() => setOpen(shut ? n : null)}>
                        {lost && (
                          <span className="ms" aria-hidden="true">
                            search
                          </span>
                        )}
                        <span className="fmpick-t">
                          {picked ? <Middle text={nameOf(n)} /> : lost ? "Not found; look it up" : `Pick from ${options.length} ${options.length === 1 ? "match" : "matches"}`}
                        </span>
                        <span className="ms" aria-hidden="true">
                          {shut ? "arrow_drop_down" : "arrow_drop_up"}
                        </span>
                      </button>
                    </td>
                  </tr>,
                  !shut && (
                    <tr key={`${n}:lookup`} className="fm-lookup">
                      <td className="l" colSpan={2}>
                        <Lookup
                          name={n}
                          options={options}
                          picked={picked}
                          onPick={(f) => {
                            if (f) setChosen((c) => ({ ...c, [f.isin]: f.name }));
                            setPicks((p) => ({ ...p, [n]: f?.isin ?? NONE }));
                            setOpen(null);
                          }}
                        />
                      </td>
                    </tr>
                  ),
                ];
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
