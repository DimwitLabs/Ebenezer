import { date } from "../lib/format";
import { Info } from "../design-system/Fields";

// A broker shows live prices, so the day a total was priced, and why it can lag, sits beside every total of holdings.
export default function ClosingPrices({ day, lead = "Closing prices of" }: { day: string; lead?: string }) {
  return (
    <>
      {lead} {date(day)}{" "}
      <Info text="I price from the exchanges' and AMFI's closing prices, which come out each evening after markets shut. A broker showing live prices will differ by the day's move." />
    </>
  );
}
