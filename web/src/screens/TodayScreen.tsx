import { Button, Icon } from "@dimwitlabs/youdimwit";
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import SetupList from "../components/SetupList";
import { useNavigate } from "react-router-dom";

import Chart, { SEG, token } from "../design-system/Chart";
import Ghosts, { type Ghost } from "../components/Ghosts";
import XirrTrend from "../components/XirrTrend";
import Amount from "../design-system/Amount";
import { EbenezerNote, useUnheard } from "../components/Note";
import { CardHead } from "../design-system/CardHead";
import { Empty } from "../design-system/Empty";
import { PageHead } from "../design-system/PageHead";
import ClosingPrices from "../components/ClosingPrices";
import { Stat } from "../design-system/Stat";
import OpeningNote from "../components/OpeningNote";
import { Item } from "../design-system/Item";
import Protected from "../components/Protected";
import NewsRead from "../components/NewsRead";
import { markNews, tabOf, type NewsDigest, type NewsItem, type Snapshot, type Summary } from "../lib/api";
import { date, money, pct, plainPct, realReturn, short, tone } from "../lib/format";
import { useInterval, useLoad } from "../lib/hooks";
import { usePortfolio, useSession, useTo } from "../lib/session";
import Spinner from "../design-system/Spinner";
import { useCount } from "../design-system/motion";

function Past({ snapshots }: { snapshots: Snapshot[] }) {
  const { user } = useSession();
  if (snapshots.length < 2) {
    const sooner = user?.isOwner ? "You can run a snapshot sooner from Schedules under Admin." : "The owner can run a snapshot sooner from Schedules under Admin.";
    return <p className="help">I write down your net worth every evening after prices come in. This chart fills in from the second evening. {sooner}</p>;
  }
  return (
    <Chart
      deps={[snapshots]}
      option={() => ({
        grid: { left: 8, right: 8, top: 16, bottom: 24, containLabel: true },
        tooltip: { trigger: "axis", valueFormatter: (v: number) => money(v) },
        xAxis: { type: "category", data: snapshots.map((s) => s.day), axisLine: { lineStyle: { color: token("--hero-line") } }, axisLabel: { color: token("--hero-ink2") } },
        yAxis: { type: "value", splitLine: { lineStyle: { color: token("--hero-line") } }, axisLabel: { color: token("--hero-ink2"), formatter: (v: number) => short(v) } },
        series: [
          {
            name: "Net worth",
            type: "line",
            data: snapshots.map((s) => s.netWorth),
            showSymbol: false,
            lineStyle: { width: 3, color: token("--seg1") },
            itemStyle: { color: token("--seg1") },
            areaStyle: { color: token("--seg1"), opacity: 0.15 },
          },
          {
            name: "Put in",
            type: "line",
            data: snapshots.map((s) => s.invested),
            showSymbol: false,
            lineStyle: { width: 1.5, type: "dashed", color: token("--hero-ink2") },
            itemStyle: { color: token("--hero-ink2") },
          },
        ],
      })}
    />
  );
}

function Present({ summary }: { summary: Summary }) {
  const rows = summary.sectionList
    .flatMap((s) => {
      const r = summary.sections.find((x) => x.sectionId === s.id);
      return s.counts && r && r.value > 0 ? [{ s, r }] : [];
    })
    .map((x, i) => ({ ...x, color: `var(${SEG[i % SEG.length]})` }));
  const assets = rows.reduce((a, x) => a + x.r.value, 0);
  if (assets === 0) return <p className="help">Nothing counted yet. Bring something in from Data.</p>;
  return (
    <>
      <div className="alloc grow">
        {rows.map((x) => (
          <i key={x.s.id} style={{ width: `${(x.r.value / assets) * 100}%`, background: x.color }} title={x.s.name} />
        ))}
      </div>
      <div className="allocl">
        {rows.map((x) => (
          <div key={x.s.id}>
            <i style={{ background: x.color }} />
            {x.s.name} <b className="num">{plainPct(x.r.value / assets, 0)}</b>
          </div>
        ))}
      </div>
    </>
  );
}

const HORIZON = [5, 10, 20];

const GAP = 12;

/**
 * Draws a lane's track with each point's label under it. A label that would run into the one before it goes above the
 * track instead, and only when both sides are taken is it nudged sideways.
 */
function Pips({ at, color, children }: { at: { x: number; label: ReactNode }[]; color: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [placed, setPlaced] = useState<{ left: number; up: boolean }[] | null>(null);
  const xs = at.map((p) => p.x);
  const key = xs.join();
  useLayoutEffect(() => {
    const row = ref.current;
    if (!row) return;
    const place = () => {
      const w = row.clientWidth;
      const widths = [...row.querySelectorAll<HTMLElement>(":scope > .lane-pl")].map((el) => el.offsetWidth);
      const order = xs.map((_, i) => i).sort((a, b) => xs[a] - xs[b]);
      const out: { left: number; up: boolean }[] = [];
      let down = -Infinity;
      let up = -Infinity;
      for (const i of order) {
        const natural = Math.min(Math.max((xs[i] / 100) * w - widths[i] / 2, 0), w - widths[i]);
        if (natural >= down + GAP) {
          out[i] = { left: natural, up: false };
          down = natural + widths[i];
        } else if (natural >= up + GAP) {
          out[i] = { left: natural, up: true };
          up = natural + widths[i];
        } else {
          const left = Math.min(down + GAP, w - widths[i]);
          out[i] = { left, up: false };
          down = left + widths[i];
        }
      }
      setPlaced(out);
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(row);
    return () => watch.disconnect();
    // Keyed on positions: the points are new objects every render.
  }, [key]);
  return (
    <div className={`lane-p${placed?.some((p) => p.up) ? " up" : ""}`} ref={ref} style={{ "--lane": color } as CSSProperties}>
      {children}
      {at.map((p, i) => (
        <i key={`s${i}`} className={`lane-stem${placed?.[i].up ? " up" : ""}`} style={{ left: `${p.x}%` }} />
      ))}
      {at.map((p, i) => (
        <span key={i} className={`lane-pl${placed?.[i].up ? " up" : ""}`} style={placed ? { left: placed[i].left } : { left: `${p.x}%`, transform: "translateX(-50%)" }}>
          {p.label}
        </span>
      ))}
    </div>
  );
}

function Future({ summary }: { summary: Summary }) {
  const r = summary.wealth;
  const now = summary.netWorth;
  const rate = r.eligible && r.xirr !== null ? r.xirr : null;
  const infl = r.inflation / 100;
  const lanes = [
    ...(rate !== null ? [{ key: "xirr", label: `At your ${pct(rate)}`, color: "var(--hero-gain)", at: (y: number) => now * (1 + rate) ** y }] : []),
    { key: "infl", label: `At ${r.inflation}%, just keeping up`, color: "var(--md-sys-color-tertiary)", at: (y: number) => now * (1 + infl) ** y },
    // What the estimate will buy then, in today's rupees; with no XIRR to grow by, what today's money will.
    rate !== null
      ? { key: "real", label: "What that buys, in today's money", color: rate < infl ? "var(--hero-loss)" : "var(--seg3)", at: (y: number) => now * ((1 + rate) / (1 + infl)) ** y }
      : { key: "real", label: "What today's money buys", color: "var(--hero-loss)", at: (y: number) => now / (1 + infl) ** y },
  ];
  // Log scale: compounding is a straight run, so 5, 10 and 20 years sit evenly along each bar and shrinking mirrors growing.
  const ends = lanes.flatMap((l) => [l.at(0), l.at(20)]).filter((v) => v > 0);
  const lo = Math.log(Math.min(...ends));
  const hi = Math.log(Math.max(...ends));
  const x = (v: number) => (hi === lo ? 50 : 3 + (94 * (Math.log(Math.max(v, Math.exp(lo))) - lo)) / (hi - lo));
  if (now <= 0) return <p className="help">The future needs a net worth above nothing to grow from.</p>;
  return (
    <div className="lanes">
      {lanes.map((l, i) => {
        const [a, b] = [x(now), x(l.at(20))].sort((m, n) => m - n);
        return (
          <div key={l.key} className="lane">
            <div className="lane-r" style={{ gridRow: i + 1 }}>
              <Pips
                color={l.color}
                at={HORIZON.map((y) => ({
                  x: x(l.at(y)),
                  label: (
                    <>
                      <b className="num">{short(l.at(y))}</b> in {y}y
                    </>
                  ),
                }))}
              >
                <div className="lane-t">
                  <i className="lane-b" style={{ left: `calc(${a}% - 10px)`, width: `calc(${b - a}% + 20px)`, background: l.color }} />
                  {HORIZON.map((y) => (
                    <i key={y} className="lane-d" style={{ left: `${x(l.at(y))}%` }} title={`${y} years: ${money(l.at(y))}`} />
                  ))}
                </div>
              </Pips>
            </div>
          </div>
        );
      })}
      <i className="lanes-now" style={{ left: `${x(now)}%`, gridRow: `1 / ${lanes.length + 1}` }} />
      <div className="lanes-foot" style={{ gridRow: lanes.length + 1 }}>
        <span style={{ left: `${x(now)}%` }}>
          Today <b className="num">{short(now)}</b>
        </span>
      </div>
      <div className="allocl lanes-key" style={{ gridRow: lanes.length + 2 }}>
        {lanes.map((l) => (
          <div key={l.key}>
            <i style={{ background: l.color }} />
            {l.label}
          </div>
        ))}
      </div>
    </div>
  );
}

function Note({ summary, onOpen }: { summary: Summary; onOpen: (tab: string) => void }) {
  const { lead, sees, writing, lines = [], signoff } = summary.note;
  const notes = useUnheard()(lines).map((l) => {
    const s = l.section ? summary.sectionList.find((x) => x.id === l.section) : undefined;
    return { icon: l.icon, text: l.text, action: s ? { label: `Open ${s.name}`, onClick: () => onOpen(tabOf(s)) } : undefined };
  });
  return (
    <EbenezerNote
      className="s4"
      lead={lead}
      lines={notes}
      ack="lines"
      sees={sees}
      writing={writing}
      signoff={signoff}
      meta={summary.pricedOn ? `Prices from ${date(summary.pricedOn)}` : "No prices fetched yet"}
    />
  );
}

function WealthTiles({ summary, minDays }: { summary: Summary; minDays: number }) {
  const r = summary.wealth;
  const ready = r.eligible && r.xirr !== null;
  const real = realReturn(r.xirr, r.inflation);
  const wait = r.days === 0 ? "no dated money in yet" : `shows after ${minDays} days, at ${r.days}`;
  return (
    <>
      <Stat className="card tile s3" label="Wealth XIRR" value={ready ? pct(r.xirr) : "—"} tone={ready ? tone(r.xirr) : undefined} sub={ready ? "a year, every rupee counted" : wait} />
      <Stat
        className="card tile s3"
        label={`Same money in ${summary.benchmark}`}
        value={ready ? pct(r.benchmark) : "—"}
        tone={ready ? tone(r.benchmark) : undefined}
        sub={ready ? "a year, on the same days" : wait}
      />
      <Stat className="card tile s3" label={`After ${r.inflation}% inflation`} value={ready ? pct(real) : "—"} tone={ready ? tone(real) : undefined} sub={ready ? "a year, in today's rupees" : wait} />
      {summary.liabilities > 0 ? (
        <Stat className="card tile s3" label="You owe" value={<Amount n={summary.liabilities} />} sub={`against ${short(summary.assets)} owned`} />
      ) : (
        <Stat className="card tile s3" label="You own" value={<Amount n={summary.assets} />} sub="nothing owed" />
      )}
    </>
  );
}

function NetWorth({ n, portfolio }: { n: number; portfolio: string }) {
  const counted = useCount(n, portfolio);
  return <span className="big num">{counted === null ? <Amount n={n} /> : short(counted)}</span>;
}

export default function TodayScreen() {
  const p = usePortfolio();
  const { data: summary, error, reload } = useLoad<Summary>(`/portfolios/${p.id}/summary`);
  useInterval(reload, summary?.notesPending ? 4000 : null);
  const { data: snapshots } = useLoad<Snapshot[]>(`/portfolios/${p.id}/snapshots`);
  const { data: news, setData: setNews } = useLoad<NewsItem[]>(`/portfolios/${p.id}/news`);
  const { data: digest } = useLoad<NewsDigest | null>(`/portfolios/${p.id}/news/digest`);
  const [ghost, setGhost] = useState<Ghost>("present");
  const navigate = useNavigate();
  const to = useTo();

  // As on the News page, following a story marks it read, which makes room here for the next one.
  const opened = (id: number) => {
    const set = (read: boolean) => setNews((d) => d && d.map((n) => (n.id === id ? { ...n, read } : n)));
    set(true);
    markNews(p.id, [id], { read: true }).catch(() => set(false));
  };

  if (error)
    return (
      <p className="error" role="alert">
        {error}
      </p>
    );
  if (!summary) return <Spinner className="loading" />;
  // Holdings with no known cost sit outside the comparison, or their whole value would read as gain.
  const gain = summary.assets - summary.unknown - summary.invested;
  const signals = (news ?? []).filter((n) => n.verdict === "signal");
  const signal = signals.filter((n) => !n.read).slice(0, 4);

  return (
    <>
      <PageHead title="Today" status={summary.pricedOn ? <ClosingPrices day={summary.pricedOn} /> : "Not priced yet"}>
        <Ghosts value={ghost} onChange={setGhost} />
      </PageHead>
      <SetupList />
      <div className="grid">
        {summary.unknown > 0 && (
          <div className="s12">
            <OpeningNote summary={summary} />
          </div>
        )}
        <section className="card hero s8">
          <span className="eyebrow">Net worth</span>
          <NetWorth n={summary.netWorth} portfolio={p.id} />
          {summary.invested > 0 && (
            <span className={`delta ${tone(gain)}`}>
              <span className="ms" aria-hidden="true">
                {gain < 0 ? "south_east" : "north_east"}
              </span>
              <b className="num">
                <Amount n={gain} sign />
              </b>{" "}
              {gain < 0 ? "below" : "above"} the <Amount n={summary.invested} /> you put in
              {summary.unknown > 0 && (
                <span className="dim">
                  {" "}
                  · <Amount n={summary.unknown} /> with no known cost left out
                </span>
              )}
            </span>
          )}
          {/* All three stay laid out so the card keeps the tallest one's height and the note beside it holds still. */}
          <div className="lens">
            {(["past", "present", "future"] as Ghost[]).map((g) => (
              <div key={g === ghost ? `${g}-on` : g} className={g === ghost ? "enter" : undefined} inert={g !== ghost}>
                {g === "past" && <Past snapshots={snapshots ?? []} />}
                {g === "present" && <Present summary={summary} />}
                {g === "future" && <Future summary={summary} />}
              </div>
            ))}
          </div>
        </section>
        <Note summary={summary} onOpen={(tab) => navigate(to(`/portfolio?tab=${tab}`))} />
        <WealthTiles summary={summary} minDays={p.settings.xirrMinDays} />
        {summary.protection && <Protected p={summary.protection} owed={summary.liabilities} onOpen={() => navigate(to("/portfolio?tab=insurance"))} />}
        <section className="card s6">
          <CardHead title="XIRR over the years">
            <Button variant="text" trailingIcon icon={<Icon>chevron_right</Icon>} onClick={() => navigate(to("/portfolio"))}>
              Holdings
            </Button>
          </CardHead>
          <XirrTrend portfolio={p.id} benchmark={summary.benchmark} />
        </section>
        <section className="card s6 todnews">
          <CardHead title="News">
            <Button variant="text" trailingIcon icon={<Icon>chevron_right</Icon>} onClick={() => navigate(to("/news"))}>
              All news
            </Button>
          </CardHead>
          <NewsRead read={digest} />
          {signal.map((n) => (
            <Item key={n.id} icon="article" title={n.title} detail={`${n.scrips.join(", ")} · ${n.reason || n.source}`} href={n.link} onClick={() => opened(n.id)} />
          ))}
          {signal.length === 0 && (
            <Empty
              inline
              icon="notifications_paused"
              title={signals.length > 0 ? "You have read everything worth your time." : `Nothing worth your time in the last ${p.settings.news.windowDays} days.`}
            />
          )}
        </section>
      </div>
    </>
  );
}
