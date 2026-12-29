import { Icon, IconButton } from "@dimwitlabs/youdimwit";
import { useCallback, useEffect, useState } from "react";

import { IconBadge } from "../design-system/Badge";
import Dialog from "../design-system/Dialog";
import { Item } from "../design-system/Item";
import Spinner from "../design-system/Spinner";
import { post, type Card, type CardPerks } from "../lib/api";
import { sentence } from "../lib/format";
import { usePortfolio } from "../lib/session";
import { cardOnPage, shortDay } from "../lib/spends";

const ICONS: Record<string, string> = {
  cashback: "savings",
  points: "star",
  lounge: "airline_seat_recline_extra",
  waiver: "money_off",
  fuel: "local_gas_station",
  milestone: "flag",
  welcome: "celebration",
  insurance: "health_and_safety",
  movie: "movie",
  golf: "golf_course",
  dining: "restaurant",
  concierge: "concierge",
  travel: "flight",
};

export default function PerksDialog({ card, onClose }: { card: Card; onClose: () => void }) {
  const p = usePortfolio();
  const [data, setData] = useState<CardPerks | null>(null);
  const [looking, setLooking] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const look = useCallback(
    (again: boolean) => {
      setLooking(true);
      setError(null);
      post<CardPerks>(`/portfolios/${p.id}/cards/perks`, { bank: card.bank, name: card.name, again })
        .then(setData, (e: Error) => setError(e.message))
        .finally(() => setLooking(false));
    },
    [p.id, card.bank, card.name],
  );
  useEffect(() => look(false), [look]);
  const perks = data?.perks ?? [];
  return (
    <Dialog title={`${card.name}'s Perks`} icon="percent_discount" narrow onClose={onClose}>
      {error && (
        <p className="error" role="alert">
          {sentence(error)}
        </p>
      )}
      {looking && <Spinner label="Reading its perks" />}
      {!looking && data && perks.length === 0 && <p className="help">I couldn't find this card's perks. Check that its bank and name match what the bank calls it.</p>}
      {!looking && perks.length > 0 && (
        <ul className="perks">
          {perks.map((x) => (
            <li key={x.text}>
              <IconBadge icon={ICONS[x.kind] ?? "redeem"} size={36} tone="pc" />
              <span title={x.text}>{x.text}</span>
            </li>
          ))}
        </ul>
      )}
      {!looking && data?.link && (
        <Item
          className="perks-from"
          icon="language"
          tone="idle"
          title={
            <a href={data.link} target="_blank" rel="noreferrer">
              {cardOnPage(data.link) || data.source}
            </a>
          }
          detail={`${data.source} · read ${data.byAi ? "by AI " : ""}on ${shortDay(data.readAt)}`}
        >
          <IconButton aria-label="Look again" title="Look again" onClick={() => look(true)} icon={<Icon>refresh</Icon>} />
        </Item>
      )}
    </Dialog>
  );
}
