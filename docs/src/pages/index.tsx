import type { CSSProperties } from "react";

import Head from "@docusaurus/Head";
import Link from "@docusaurus/Link";
import useBaseUrl from "@docusaurus/useBaseUrl";
import Layout from "@theme/Layout";

import { Copy, Icon, type Line, Snaps, Typed } from "../components/Landing";
import Day from "../components/Landing/Day";
import Dial from "../components/Landing/Dial";
import { usePinned } from "../components/Landing/pinned";

const VERDICTS: Line[] = [
  ["Your money earned ", ["9.4%", "up"], " a year. The same rupees in the Nifty 50 earned ", ["13.8%", "down"], "."],
  ["Your stocks earn ", ["6.2%", "down"], " a year. The index earned ", ["13.5%", "up"], " on the same days."],
  ["Gold is ", ["33%", "up"], " above what you paid, the best of anything you own."],
];

const NEVER = [
  ["dns", "Keep Your Rows Elsewhere", "Everything lives in your own database, on your own server."],
  ["description", "Upload Your Statements", "PDFs are read in your browser, on your device."],
  ["visibility_off", "Show The AI Your Files", "For imports it gets made-up rows shaped like yours."],
  ["wifi_off", "Let A Script Phone Home", "Tidy-up scripts run with no network at all."],
];

const GHOSTS = [
  ["Past", "Your worth on every day you have held it, and what the bad months really did."],
  ["Present", "Where you stand today, against the same money in the index on the same days."],
  ["Future", "Where today leads if nothing new goes in, in today's rupees."],
];

const AI = [
  ["key", "Your Key", "I reach models through OpenRouter. You pay only for what I use."],
  ["tune", "Your Model", "Pick any from the list, priced per million tokens. Each portfolio may have its own."],
  ["calculate", "My Sums", "Returns, the index and every total are worked out by me, never by the model."],
  ["lock", "Sealed Away", "The key is encrypted before it is saved, and never shown again, not even to you."],
];

const MORE = [
  ["payments", "No Data Bill", "Exchange and AMFI prices, free every evening."],
  ["monitor_heart", "I Watch My Sources", "Two failures in a row and you hear from me."],
  ["mail", "A Morning Report", "Net worth, my note and the news, by mail."],
  ["record_voice_over", "To Your Taste", "Pick my personality and tone, or write your own."],
  ["group", "For The Family", "Share a portfolio with the people you keep books with."],
  ["api", "Your Own Scripts", "A read-only API for your scripts and dashboards."],
];

function Ctas() {
  return (
    <div className="ctas">
      <a className="btn" href="#run">
        <Icon name="dns" />
        Run me
      </a>
      <Link className="btn tonal" to="/docs">
        <Icon name="menu_book" />
        Read the docs
      </Link>
    </div>
  );
}

const stages = (n: number) => ({ "--n": n }) as CSSProperties;

function Never() {
  const [ref, stage] = usePinned(NEVER.length);
  return (
    <section className="band hold never" id="never" ref={ref} style={stages(NEVER.length)}>
      <Snaps stages={NEVER.length} />
      <div className="stick">
        <div className="head">
          <span className="kick">Private By Design</span>
          <h2>What I Will Not Do</h2>
          <p>The same four promises the app shows under your name.</p>
        </div>
        <Tiles items={NEVER} four lastLit={stage} />
      </div>
    </section>
  );
}

function Ai() {
  const [ref, stage, go] = usePinned(3);
  return (
    <section className="band hold" id="ai" ref={ref} style={stages(3)}>
      <Snaps stages={3} />
      <div className="stick">
        <div className="head">
          <span className="kick">Bring Your Own Key</span>
          <h2>How Much AI Is Up To You</h2>
          <p>The model reads and writes for me. The sums I do myself. Each portfolio picks one of three levels.</p>
        </div>
        <Dial level={stage} onPick={go} />
      </div>
    </section>
  );
}

function More() {
  const [ref, stage] = usePinned(MORE.length);
  return (
    <section className="band hold quick" id="more" ref={ref} style={stages(MORE.length)}>
      <Snaps stages={MORE.length} />
      <div className="stick">
        <div className="head">
          <h2>…More?</h2>
        </div>
        <Tiles items={MORE} lastLit={stage} />
      </div>
    </section>
  );
}

function Tiles({ items, four, lastLit = items.length }: { items: string[][]; four?: boolean; lastLit?: number }) {
  return (
    <ul className={four ? "tiles four" : "tiles"} role="list">
      {items.map(([icon, title, text], i) => (
        <li key={title} className={i > lastLit ? "tile dim" : "tile"}>
          <Icon name={icon} />
          <h3>{title}</h3>
          <p>{text}</p>
        </li>
      ))}
    </ul>
  );
}

const LD = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Ebenezer",
  url: "https://ebenezer.dimwit.me/",
  description:
    "A self-hosted ledger for everything an Indian investor owns. It prices holdings each evening from free exchange and AMFI data, works out XIRR against the Nifty 50, judges the news and keeps your expenses and credit cards.",
  applicationCategory: "FinanceApplication",
  operatingSystem: "Linux, macOS, Windows (Docker)",
  image: "https://ebenezer.dimwit.me/img/og.png",
  license: "https://opensource.org/licenses/MIT",
  isAccessibleForFree: true,
  offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
  author: { "@type": "Organization", name: "Dimwit Labs", url: "https://dimwit.me" },
  sameAs: ["https://github.com/DimwitLabs/Ebenezer"],
};

export default function Home() {
  const logo = useBaseUrl("/img/ebenezer.svg");
  return (
    <Layout description="I keep a ledger of everything you own, on your own server, and I tell you plainly how it is doing.">
      <Head>
        <title>Ebenezer: A Self-Hosted Ledger For Everything You Own</title>
        <meta property="og:title" content="Ebenezer: A Self-Hosted Ledger For Everything You Own" />
        <script type="application/ld+json">{JSON.stringify(LD)}</script>
      </Head>
      <main className="eb">
        <section className="hero">
          <span className="brand">
            <img src={logo} alt="" width="52" height="52" />
            Ebenezer
          </span>
          <h1>
            Bah, <em>Humbug!</em>
          </h1>
          <p className="lede">I keep a ledger of everything you own, on your own server, and I tell you plainly how it is doing. Shares, funds, gold, deposits, loans, and what you spend.</p>
          <Typed lines={VERDICTS} />
          <p className="small">Every dated rupee counted, against the same money on the same days.</p>
          <Ctas />
          <a className="cue" href="#day">
            <span className="kick">Look Inside</span>
            <Icon name="expand_more" />
          </a>
        </section>

        <section className="band" id="philosophy">
          <div className="creed">
            <span className="kick">Philosophy</span>
            <h2>Sit Down With Your Money</h2>
            <p>I read no SMS and no inbox. You bring your money to me by hand, so that now and then you sit down with it and look. What you enter yourself, you notice.</p>
            <Link className="btn" to="/docs/philosophy">
              <Icon name="menu_book" />
              Read why
            </Link>
          </div>
        </section>

        <Day />

        <section className="band" id="name">
          <div className="head">
            <span className="kick">About The Name</span>
            <h2>Yes, That Ebenezer</h2>
            <p>Ebenezer Scrooge counted every coin and thought most spending was humbug, until three ghosts kept him up all night. He came out of it better with his money and with his people.</p>
          </div>
          <ul className="tiles" role="list">
            {GHOSTS.map(([title, text]) => (
              <li key={title} className="tile">
                <span className="ms" aria-hidden="true">
                  <svg width="22" height="22">
                    <use href="#ghost" />
                  </svg>
                </span>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <Never />
        <Ai />
        <section className="band">
          <div className="head">
            <span className="kick">The Model</span>
            <h2>Yours To Choose, Mine To Check</h2>
            <p>I reach it with your key, and I never let it do the arithmetic.</p>
          </div>
          <Tiles items={AI} four />
        </section>
        <More />

        <section className="band run" id="run">
          <div className="head">
            <span className="kick">Host Me Yourself</span>
            <h2>All You Need Is Docker</h2>
            <p>Set a database password and an encryption key, then start me. Whoever makes the first account owns the place.</p>
          </div>
          <div className="cmds">
            <Copy text="cp .env.example .env" />
            <Copy text="docker compose up -d" />
          </div>
          <p className="small">
            The <Link to="/docs/self-hosting/install">install guide</Link> covers HTTPS, your own Postgres and backups.
          </p>
        </section>

        <section className="band">
          <div className="finale">
            <h2>Know Plainly How It Is Doing</h2>
            <p>Free, open source, and yours to run.</p>
            <Ctas />
          </div>
        </section>
      </main>
    </Layout>
  );
}
