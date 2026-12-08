// Words a statement uses for its layout. Anything else could name the person, where they live or what they hold, so it is disguised.
const KEPT = new Set(
  `a an and as at by for from in into of on or per the to via with no not yes
  account accounts address advisor allotment amc amount amounts annual applicable arn as asset assets at average
  balance bank beneficiary bond bonds bonus broker brokerage buy
  cagr cap capital cash category cess charge charges client closing code commission company consolidated contact contract corporate cost credit current customer
  date dated day days debit debt demat deposit depository description details direct distributor dividend dp duty
  email entry equity exchange exit
  fee fees flexi folio folios fund funds
  gain gains gift gilt gold govt government growth gst
  hold holder holders holding holdings hybrid
  id idcw income index info information instalment investment investor invested isin issuer
  joint large ledger liquid load loss
  market maturity mid mobile mode month mutual
  name nav net no nominee nominees number
  open opening option order
  page paid pan payment payout period phone plan portfolio price principal purchase
  quantity rate realised realized redemption regular reinvest reinvestment registrar remarks reversal rta
  scheme schemes scrip sell settlement sip small stamp statement stt sub summary switch systematic
  tax tds total trade trades transaction transactions transfer type
  unit units unrealised unrealized valuation value
  withdrawal xirr year
  jan feb mar apr may jun jul aug sep sept oct nov dec
  january february march april june july august september october november december
  cr dr inr rs nsdl cdsl cams kfintech kfin nse bse`.split(/\s+/),
);

const scramble = (d: string) => (d === "0" ? "0" : String(1 + Math.floor(Math.random() * 9)));

/**
 * Disguises a statement line for the model: unknown words keep their case and length as X and x (scripts without case, like Devanagari, become x), and every digit
 * but 0 becomes a random one, so dates, amounts and codes keep their shape but say nothing true.
 */
export function mask(line: string): string {
  return line.replace(/[\p{L}\p{M}\p{N}]+/gu, (w) => {
    if (KEPT.has(w.toLowerCase())) return w;
    return w
      .replace(/[\p{L}\p{M}]/gu, (c) => (/\p{Lu}/u.test(c) ? "X" : "x"))
      .replace(/\p{N}/gu, scramble);
  });
}
